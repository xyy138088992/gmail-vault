import { Hono } from 'hono';
import { normalizeTotpSecret } from '../../shared/parser';
import {
  confirmPasswordSchema,
  createAccountSchema,
  updateAccountSchema,
} from '../../shared/schemas';
import {
  ACCOUNT_STATUSES,
  type AccountHistoryDTO,
  type AccountSecretDTO,
  type AccountStatus,
  type HistoryAction,
} from '../../shared/types';
import {
  type AccountListRow,
  buildAccountWhereClause,
  fetchSingleAccountDTO,
  fetchTagsByAccountIds,
  mapAccountRow,
  validateExistingTagIds,
} from '../lib/accounts-query';
import { writeContextAudit } from '../lib/audit';
import { CURRENT_KEY_VERSION, decryptField, encryptField } from '../lib/crypto';
import {
  accountAad,
  buildHistoryInsertStatement,
  decryptHistorySnapshot,
  decryptRowToSnapshot,
  type StoredAccountRow,
} from '../lib/history';
import { AppError, buildPaginationMeta, ok, parseJsonBody } from '../lib/response';
import { generateTotp } from '../lib/totp';
import { verifyAdminReauth } from '../middleware/auth';
import type { AppEnv } from '../types';

export const accountRoutes = new Hono<AppEnv>();

accountRoutes.get('/', async (c) => {
  const page = Math.max(1, Number(c.req.query('page') || 1) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(c.req.query('pageSize') || 50) || 50));
  const rawStatus = c.req.query('status');
  const status =
    rawStatus && (ACCOUNT_STATUSES as readonly string[]).includes(rawStatus)
      ? (rawStatus as AccountStatus)
      : undefined;

  const { whereSql, bindings, orderBySql } = buildAccountWhereClause({
    tagSlug: c.req.query('tag') || undefined,
    tagId: c.req.query('tagId') || undefined,
    untagged: c.req.query('untagged') === '1' || c.req.query('untagged') === 'true',
    region: c.req.query('region') || undefined,
    status,
    q: c.req.query('q') || undefined,
    trash: c.req.query('trash') === '1' || c.req.query('trash') === 'true',
    sort: c.req.query('sort') || 'updated_desc',
  });

  const countRow = await c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM accounts a ${whereSql}`)
    .bind(...bindings)
    .first<{ cnt: number }>();
  const total = countRow?.cnt ?? 0;
  const offset = (page - 1) * pageSize;

  const rows = await c.env.DB.prepare(
    `SELECT a.id, a.email, (a.totp_secret_enc != '') AS has_totp, a.region,
            a.recovery_email, a.status, a.note, a.version,
            a.created_at, a.updated_at, a.deleted_at
     FROM accounts a
     ${whereSql}
     ORDER BY ${orderBySql}
     LIMIT ? OFFSET ?`,
  )
    .bind(...bindings, pageSize, offset)
    .all<AccountListRow>();

  const tagMap = await fetchTagsByAccountIds(
    c.env,
    rows.results.map((r) => r.id),
  );
  const items = rows.results.map((row) => mapAccountRow(row, tagMap.get(row.id) ?? []));

  return ok(c, items, 200, buildPaginationMeta(page, pageSize, total));
});

accountRoutes.post('/', async (c) => {
  const body = await parseJsonBody(c, createAccountSchema);
  const totpCheck = normalizeTotpSecret(body.totpSecret);
  if (totpCheck.error) {
    throw new AppError(400, 'INVALID_TOTP_SECRET', totpCheck.error);
  }

  const dup = await c.env.DB.prepare('SELECT id, deleted_at FROM accounts WHERE email = ?')
    .bind(body.email)
    .first<{ id: string; deleted_at: number | null }>();
  if (dup) {
    throw new AppError(
      409,
      'ACCOUNT_EXISTS',
      dup.deleted_at ? '该邮箱已在回收站中，请先恢复或彻底删除' : `账号 ${body.email} 已存在`,
    );
  }

  const tagIds = await validateExistingTagIds(c.env, body.tagIds);
  const id = crypto.randomUUID();
  const now = Date.now();
  const [passwordEnc, totpEnc] = await Promise.all([
    encryptField(body.password, accountAad(id, 'password'), c.env.MASTER_ENCRYPTION_KEY),
    totpCheck.secret
      ? encryptField(totpCheck.secret, accountAad(id, 'totp'), c.env.MASTER_ENCRYPTION_KEY)
      : Promise.resolve(''),
  ]);

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `INSERT INTO accounts (
         id, email, password_enc, totp_secret_enc, region, recovery_email,
         status, note, key_version, version, created_at, updated_at, deleted_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL)`,
    ).bind(
      id,
      body.email,
      passwordEnc,
      totpEnc,
      body.region,
      body.recoveryEmail,
      body.status,
      body.note,
      CURRENT_KEY_VERSION,
      now,
      now,
    ),
    await buildHistoryInsertStatement(c.env, {
      accountId: id,
      action: 'create',
      changedFields: ['email', 'password', ...(totpCheck.secret ? ['totpSecret'] : [])],
      snapshot: {
        email: body.email,
        password: body.password,
        totpSecret: totpCheck.secret,
        region: body.region,
        recoveryEmail: body.recoveryEmail,
        status: body.status,
        note: body.note,
      },
      createdAt: now,
    }),
  ];

  for (const tagId of tagIds) {
    statements.push(
      c.env.DB.prepare(
        'INSERT INTO account_tags (account_id, tag_id, created_at) VALUES (?, ?, ?)',
      ).bind(id, tagId, now),
    );
  }

  await c.env.DB.batch(statements);
  await writeContextAudit(c, 'account.create', id, `email=${body.email}`);

  const created = await fetchSingleAccountDTO(c.env, id);
  return ok(c, created, 201);
});

accountRoutes.patch('/:id', async (c) => {
  const id = c.req.param('id');
  const body = await parseJsonBody(c, updateAccountSchema);

  const existing = await c.env.DB.prepare(
    `SELECT id, email, password_enc, totp_secret_enc, region, recovery_email,
            status, note, key_version, version, created_at, updated_at, deleted_at
     FROM accounts WHERE id = ?`,
  )
    .bind(id)
    .first<StoredAccountRow>();

  if (!existing || existing.deleted_at !== null) {
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', '账号不存在或已在回收站');
  }

  if (existing.version !== body.version) {
    throw new AppError(409, 'VERSION_CONFLICT', '账号已被其他窗口修改，请刷新后重试');
  }

  let nextEmail = existing.email;
  if (body.email !== undefined && body.email !== existing.email) {
    const dup = await c.env.DB.prepare('SELECT id FROM accounts WHERE email = ? AND id != ?')
      .bind(body.email, id)
      .first<{ id: string }>();
    if (dup) {
      throw new AppError(409, 'ACCOUNT_EXISTS', `账号 ${body.email} 已存在`);
    }
    nextEmail = body.email;
  }

  const changedFields: string[] = [];
  if (nextEmail !== existing.email) changedFields.push('email');

  let nextPasswordEnc = existing.password_enc;
  if (body.password !== undefined) {
    nextPasswordEnc = await encryptField(
      body.password,
      accountAad(id, 'password'),
      c.env.MASTER_ENCRYPTION_KEY,
    );
    changedFields.push('password');
  }

  let nextTotpEnc = existing.totp_secret_enc;
  if (body.totpSecret !== undefined) {
    const totpCheck = normalizeTotpSecret(body.totpSecret);
    if (totpCheck.error) {
      throw new AppError(400, 'INVALID_TOTP_SECRET', totpCheck.error);
    }
    nextTotpEnc = totpCheck.secret
      ? await encryptField(totpCheck.secret, accountAad(id, 'totp'), c.env.MASTER_ENCRYPTION_KEY)
      : '';
    changedFields.push('totpSecret');
  }

  const nextRegion = body.region ?? existing.region;
  if (nextRegion !== existing.region) changedFields.push('region');

  const nextRecovery = body.recoveryEmail ?? existing.recovery_email;
  if (nextRecovery !== existing.recovery_email) changedFields.push('recoveryEmail');

  const nextStatus = body.status ?? (existing.status as AccountStatus);
  if (nextStatus !== existing.status) changedFields.push('status');

  const nextNote = body.note ?? existing.note;
  if (nextNote !== existing.note) changedFields.push('note');

  const validatedTagIds =
    body.tagIds !== undefined ? await validateExistingTagIds(c.env, body.tagIds) : undefined;
  if (validatedTagIds !== undefined) changedFields.push('tags');

  const now = Date.now();
  const oldSnapshot = await decryptRowToSnapshot(c.env, existing);

  const updateRes = await c.env.DB.prepare(
    `UPDATE accounts
     SET email = ?, password_enc = ?, totp_secret_enc = ?, region = ?,
         recovery_email = ?, status = ?, note = ?, key_version = ?,
         version = version + 1, updated_at = ?
     WHERE id = ? AND version = ? AND deleted_at IS NULL`,
  )
    .bind(
      nextEmail,
      nextPasswordEnc,
      nextTotpEnc,
      nextRegion,
      nextRecovery,
      nextStatus,
      nextNote,
      CURRENT_KEY_VERSION,
      now,
      id,
      body.version,
    )
    .run();

  if (!updateRes.meta.changes) {
    throw new AppError(409, 'VERSION_CONFLICT', '账号已被其他窗口修改，请刷新后重试');
  }

  const followUps: D1PreparedStatement[] = [];
  if (changedFields.length > 0) {
    followUps.push(
      await buildHistoryInsertStatement(c.env, {
        accountId: id,
        action: 'update',
        changedFields,
        snapshot: oldSnapshot,
        createdAt: now,
      }),
    );
  }

  if (validatedTagIds !== undefined) {
    followUps.push(c.env.DB.prepare('DELETE FROM account_tags WHERE account_id = ?').bind(id));
    for (const tagId of validatedTagIds) {
      followUps.push(
        c.env.DB.prepare(
          'INSERT INTO account_tags (account_id, tag_id, created_at) VALUES (?, ?, ?)',
        ).bind(id, tagId, now),
      );
    }
  }

  if (followUps.length > 0) {
    await c.env.DB.batch(followUps);
  }

  await writeContextAudit(
    c,
    'account.update',
    id,
    `email=${nextEmail};fields=${changedFields.join(',')}`,
  );

  const updated = await fetchSingleAccountDTO(c.env, id);
  return ok(c, updated);
});

accountRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const permanent = c.req.query('permanent') === 'true' || c.req.query('permanent') === '1';

  const existing = await c.env.DB.prepare(
    `SELECT id, email, password_enc, totp_secret_enc, region, recovery_email,
            status, note, key_version, version, created_at, updated_at, deleted_at
     FROM accounts WHERE id = ?`,
  )
    .bind(id)
    .first<StoredAccountRow>();

  if (!existing) {
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', '账号不存在');
  }

  if (permanent) {
    const body = await parseJsonBody(c, confirmPasswordSchema);
    await verifyAdminReauth(c, body.confirmPassword);
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM account_tags WHERE account_id = ?').bind(id),
      c.env.DB.prepare('DELETE FROM account_history WHERE account_id = ?').bind(id),
      c.env.DB.prepare('DELETE FROM accounts WHERE id = ?').bind(id),
    ]);
    await writeContextAudit(c, 'account.permanent_delete', id, `email=${existing.email}`);
    return ok(c, { deleted: true, permanent: true, id });
  }

  if (existing.deleted_at !== null) {
    return ok(c, { deleted: true, permanent: false, id });
  }

  const now = Date.now();
  const snapshot = await decryptRowToSnapshot(c.env, existing);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE accounts SET deleted_at = ?, updated_at = ? WHERE id = ?').bind(
      now,
      now,
      id,
    ),
    await buildHistoryInsertStatement(c.env, {
      accountId: id,
      action: 'soft_delete',
      changedFields: ['deletedAt'],
      snapshot,
      createdAt: now,
    }),
  ]);

  await writeContextAudit(c, 'account.soft_delete', id, `email=${existing.email}`);
  return ok(c, { deleted: true, permanent: false, id });
});

accountRoutes.post('/:id/restore', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT id, email, password_enc, totp_secret_enc, region, recovery_email,
            status, note, key_version, version, created_at, updated_at, deleted_at
     FROM accounts WHERE id = ?`,
  )
    .bind(id)
    .first<StoredAccountRow>();

  if (!existing || existing.deleted_at === null) {
    throw new AppError(404, 'ACCOUNT_NOT_IN_TRASH', '回收站中未找到该账号');
  }

  const now = Date.now();
  const snapshot = await decryptRowToSnapshot(c.env, existing);
  await c.env.DB.batch([
    c.env.DB.prepare(
      'UPDATE accounts SET deleted_at = NULL, version = version + 1, updated_at = ? WHERE id = ?',
    ).bind(now, id),
    await buildHistoryInsertStatement(c.env, {
      accountId: id,
      action: 'restore',
      changedFields: ['deletedAt'],
      snapshot,
      createdAt: now,
    }),
  ]);

  await writeContextAudit(c, 'account.restore', id, `email=${existing.email}`);
  const restored = await fetchSingleAccountDTO(c.env, id);
  return ok(c, restored);
});

accountRoutes.get('/:id/secret', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare(
    'SELECT id, email, password_enc, totp_secret_enc FROM accounts WHERE id = ?',
  )
    .bind(id)
    .first<{ id: string; email: string; password_enc: string; totp_secret_enc: string }>();

  if (!row) {
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', '账号不存在');
  }

  const [password, totpSecret] = await Promise.all([
    decryptField(row.password_enc, accountAad(row.id, 'password'), c.env.MASTER_ENCRYPTION_KEY),
    row.totp_secret_enc
      ? decryptField(row.totp_secret_enc, accountAad(row.id, 'totp'), c.env.MASTER_ENCRYPTION_KEY)
      : Promise.resolve(''),
  ]);

  await writeContextAudit(c, 'account.reveal_secret', id, `email=${row.email}`);
  const dto: AccountSecretDTO = { id: row.id, email: row.email, password, totpSecret };
  return ok(c, dto);
});

accountRoutes.get('/:id/totp', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare(
    'SELECT id, totp_secret_enc FROM accounts WHERE id = ? AND deleted_at IS NULL',
  )
    .bind(id)
    .first<{ id: string; totp_secret_enc: string }>();

  if (!row) {
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', '账号不存在');
  }
  if (!row.totp_secret_enc) {
    throw new AppError(400, 'NO_TOTP', '该账号未配置 2FA 密钥');
  }

  const secret = await decryptField(
    row.totp_secret_enc,
    accountAad(row.id, 'totp'),
    c.env.MASTER_ENCRYPTION_KEY,
  );
  const totp = await generateTotp(secret);
  return ok(c, totp);
});

accountRoutes.get('/:id/history', async (c) => {
  const id = c.req.param('id');
  const rows = await c.env.DB.prepare(
    `SELECT id, account_id, action, changed_fields, created_at
     FROM account_history
     WHERE account_id = ?
     ORDER BY created_at DESC
     LIMIT 50`,
  )
    .bind(id)
    .all<{
      id: string;
      account_id: string;
      action: string;
      changed_fields: string;
      created_at: number;
    }>();

  const items: AccountHistoryDTO[] = rows.results.map((r) => ({
    id: r.id,
    accountId: r.account_id,
    action: r.action as HistoryAction,
    changedFields: safeParseStringArray(r.changed_fields),
    createdAt: r.created_at,
  }));
  return ok(c, items);
});

accountRoutes.get('/:id/history/:historyId', async (c) => {
  const accountId = c.req.param('id');
  const historyId = c.req.param('historyId');
  const row = await c.env.DB.prepare(
    `SELECT id, snapshot_enc FROM account_history WHERE id = ? AND account_id = ?`,
  )
    .bind(historyId, accountId)
    .first<{ id: string; snapshot_enc: string }>();

  if (!row) {
    throw new AppError(404, 'HISTORY_NOT_FOUND', '历史快照不存在');
  }

  const snapshot = await decryptHistorySnapshot(c.env, row.id, row.snapshot_enc);
  await writeContextAudit(c, 'account.reveal_history', accountId, `historyId=${historyId}`);
  return ok(c, snapshot);
});

function safeParseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}
