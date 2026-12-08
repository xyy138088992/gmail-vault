import { Hono } from 'hono';
import { formatAccountLine, parseImportText } from '../../shared/parser';
import {
  batchTagsSchema,
  exportAccountsSchema,
  importCommitSchema,
  importPreviewSchema,
} from '../../shared/schemas';
import type {
  ImportCommitResultDTO,
  ImportPreviewLineDTO,
  ImportPreviewResultDTO,
} from '../../shared/types';
import {
  buildAccountWhereClause,
  chunkArray,
  fetchTagsByAccountIds,
  validateExistingTagIds,
} from '../lib/accounts-query';
import { writeContextAudit } from '../lib/audit';
import { CURRENT_KEY_VERSION, decryptField, encryptField } from '../lib/crypto';
import {
  accountAad,
  buildHistoryInsertStatement,
  decryptRowToSnapshot,
  type StoredAccountRow,
} from '../lib/history';
import { ok, parseJsonBody } from '../lib/response';
import { verifyAdminReauth } from '../middleware/auth';
import type { AppEnv, Env } from '../types';

async function fetchExistingAccountsByEmail(
  env: Env,
  emails: string[],
): Promise<Map<string, StoredAccountRow>> {
  const map = new Map<string, StoredAccountRow>();
  const unique = [...new Set(emails)];
  for (const chunk of chunkArray(unique, 75)) {
    const placeholders = chunk.map(() => '?').join(', ');
    const rows = await env.DB.prepare(
      `SELECT id, email, password_enc, totp_secret_enc, region, recovery_email,
              status, note, key_version, version, created_at, updated_at, deleted_at
       FROM accounts WHERE email IN (${placeholders})`,
    )
      .bind(...chunk)
      .all<StoredAccountRow>();
    for (const row of rows.results) {
      map.set(row.email.toLowerCase(), row);
    }
  }
  return map;
}

export const accountBulkRoutes = new Hono<AppEnv>();

accountBulkRoutes.post('/import/preview', async (c) => {
  const body = await parseJsonBody(c, importPreviewSchema);
  const parsed = parseImportText(body.rawText, {
    formatPreset: body.formatPreset,
    delimiter: body.delimiter,
  });

  const validEmails = parsed.filter((p) => p.status === 'valid').map((p) => p.email);
  const existingMap = await fetchExistingAccountsByEmail(c.env, validEmails);

  let validCount = 0;
  let duplicateInInputCount = 0;
  let duplicateInDbCount = 0;
  let errorCount = 0;

  const lines: ImportPreviewLineDTO[] = parsed.map((line) => {
    let status = line.status;
    let errorMessage = line.errorMessage;
    const warnings = [...line.warnings];

    if (status === 'valid' && existingMap.has(line.email)) {
      status = 'duplicate_in_db';
      const existing = existingMap.get(line.email)!;
      if (existing.deleted_at !== null) {
        warnings.push('已存在于回收站中');
      }
    }

    if (status === 'valid') validCount += 1;
    else if (status === 'duplicate_in_input') duplicateInInputCount += 1;
    else if (status === 'duplicate_in_db') duplicateInDbCount += 1;
    else errorCount += 1;

    return {
      lineNumber: line.lineNumber,
      email: line.email,
      hasTotp: Boolean(line.totpSecret),
      region: line.region,
      recoveryEmail: line.recoveryEmail,
      note: line.note,
      detectedFormat: line.detectedFormat,
      warnings,
      status,
      errorMessage,
    };
  });

  const payload: ImportPreviewResultDTO = {
    totalLines: lines.length,
    validCount,
    duplicateInInputCount,
    duplicateInDbCount,
    errorCount,
    lines,
  };
  return ok(c, payload);
});

accountBulkRoutes.post('/import/commit', async (c) => {
  const body = await parseJsonBody(c, importCommitSchema);
  const tagIds = await validateExistingTagIds(c.env, body.tagIds);
  const parsed = parseImportText(body.rawText, {
    formatPreset: body.formatPreset,
    delimiter: body.delimiter,
  });

  const candidateEmails = parsed.filter((p) => p.status === 'valid').map((p) => p.email);
  const existingMap = await fetchExistingAccountsByEmail(c.env, candidateEmails);

  const now = Date.now();
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  const errors: Array<{ lineNumber: number; email: string; message: string }> = [];
  const pendingStatements: D1PreparedStatement[] = [];

  for (const line of parsed) {
    if (line.status === 'error') {
      failed += 1;
      errors.push({
        lineNumber: line.lineNumber,
        email: line.email,
        message: line.errorMessage || '格式错误',
      });
      continue;
    }

    if (line.status === 'duplicate_in_input') {
      skipped += 1;
      continue;
    }

    const existing = existingMap.get(line.email);
    if (!existing) {
      const id = crypto.randomUUID();
      const [passwordEnc, totpEnc] = await Promise.all([
        encryptField(line.password, accountAad(id, 'password'), c.env.MASTER_ENCRYPTION_KEY),
        line.totpSecret
          ? encryptField(line.totpSecret, accountAad(id, 'totp'), c.env.MASTER_ENCRYPTION_KEY)
          : Promise.resolve(''),
      ]);

      pendingStatements.push(
        c.env.DB.prepare(
          `INSERT INTO accounts (
             id, email, password_enc, totp_secret_enc, region, recovery_email,
             status, note, key_version, version, created_at, updated_at, deleted_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL)`,
        ).bind(
          id,
          line.email,
          passwordEnc,
          totpEnc,
          line.region,
          line.recoveryEmail,
          body.defaultStatus,
          line.note,
          CURRENT_KEY_VERSION,
          now,
          now,
        ),
        await buildHistoryInsertStatement(c.env, {
          accountId: id,
          action: 'create',
          changedFields: [
            'email',
            'password',
            ...(line.totpSecret ? ['totpSecret'] : []),
            ...(line.recoveryEmail ? ['recoveryEmail'] : []),
            ...(line.note ? ['note'] : []),
          ],
          snapshot: {
            email: line.email,
            password: line.password,
            totpSecret: line.totpSecret,
            region: line.region,
            recoveryEmail: line.recoveryEmail,
            status: body.defaultStatus,
            note: line.note,
          },
          createdAt: now,
        }),
      );

      for (const tagId of tagIds) {
        pendingStatements.push(
          c.env.DB.prepare(
            'INSERT OR IGNORE INTO account_tags (account_id, tag_id, created_at) VALUES (?, ?, ?)',
          ).bind(id, tagId, now),
        );
      }
      created += 1;
      continue;
    }

    if (body.strategy === 'skip') {
      skipped += 1;
      continue;
    }

    const oldSnapshot = await decryptRowToSnapshot(c.env, existing);
    const isOverwrite = body.strategy === 'overwrite';

    const nextPasswordEnc = isOverwrite
      ? await encryptField(
          line.password,
          accountAad(existing.id, 'password'),
          c.env.MASTER_ENCRYPTION_KEY,
        )
      : existing.password_enc;

    let nextTotpEnc = existing.totp_secret_enc;
    if (isOverwrite && line.totpSecret) {
      nextTotpEnc = await encryptField(
        line.totpSecret,
        accountAad(existing.id, 'totp'),
        c.env.MASTER_ENCRYPTION_KEY,
      );
    } else if (!isOverwrite && !existing.totp_secret_enc && line.totpSecret) {
      nextTotpEnc = await encryptField(
        line.totpSecret,
        accountAad(existing.id, 'totp'),
        c.env.MASTER_ENCRYPTION_KEY,
      );
    }

    const nextRegion = isOverwrite
      ? line.region || existing.region
      : existing.region || line.region;
    const nextRecovery = isOverwrite
      ? line.recoveryEmail || existing.recovery_email
      : existing.recovery_email || line.recoveryEmail;
    const nextNote = isOverwrite ? line.note || existing.note : existing.note || line.note;

    pendingStatements.push(
      c.env.DB.prepare(
        `UPDATE accounts
         SET password_enc = ?, totp_secret_enc = ?, region = ?, recovery_email = ?, note = ?,
             deleted_at = NULL, key_version = ?, version = version + 1, updated_at = ?
         WHERE id = ?`,
      ).bind(
        nextPasswordEnc,
        nextTotpEnc,
        nextRegion,
        nextRecovery,
        nextNote,
        CURRENT_KEY_VERSION,
        now,
        existing.id,
      ),
      await buildHistoryInsertStatement(c.env, {
        accountId: existing.id,
        action: 'import_overwrite',
        changedFields: isOverwrite ? ['password', 'totpSecret', 'region'] : ['fill_empty'],
        snapshot: oldSnapshot,
        createdAt: now,
      }),
    );

    for (const tagId of tagIds) {
      pendingStatements.push(
        c.env.DB.prepare(
          'INSERT OR IGNORE INTO account_tags (account_id, tag_id, created_at) VALUES (?, ?, ?)',
        ).bind(existing.id, tagId, now),
      );
    }
    updated += 1;
  }

  for (const batch of chunkArray(pendingStatements, 40)) {
    await c.env.DB.batch(batch);
  }

  await writeContextAudit(
    c,
    'account.batch_import',
    '',
    `strategy=${body.strategy};created=${created};updated=${updated};skipped=${skipped};failed=${failed}`,
  );

  const result: ImportCommitResultDTO = { created, updated, skipped, failed, errors };
  return ok(c, result);
});

accountBulkRoutes.post('/batch-tags', async (c) => {
  const body = await parseJsonBody(c, batchTagsSchema);
  const tagIds = await validateExistingTagIds(c.env, body.tagIds);
  const accountIds = [...new Set(body.accountIds)];
  const now = Date.now();
  const statements: D1PreparedStatement[] = [];

  if (body.mode === 'replace') {
    for (const accountId of accountIds) {
      statements.push(
        c.env.DB.prepare('DELETE FROM account_tags WHERE account_id = ?').bind(accountId),
      );
      for (const tagId of tagIds) {
        statements.push(
          c.env.DB.prepare(
            'INSERT OR IGNORE INTO account_tags (account_id, tag_id, created_at) VALUES (?, ?, ?)',
          ).bind(accountId, tagId, now),
        );
      }
    }
  } else if (body.mode === 'add') {
    for (const accountId of accountIds) {
      for (const tagId of tagIds) {
        statements.push(
          c.env.DB.prepare(
            'INSERT OR IGNORE INTO account_tags (account_id, tag_id, created_at) VALUES (?, ?, ?)',
          ).bind(accountId, tagId, now),
        );
      }
    }
  } else {
    for (const accountId of accountIds) {
      for (const tagId of tagIds) {
        statements.push(
          c.env.DB.prepare(
            'DELETE FROM account_tags WHERE account_id = ? AND tag_id = ?',
          ).bind(accountId, tagId),
        );
      }
    }
  }

  for (const batch of chunkArray(statements, 40)) {
    await c.env.DB.batch(batch);
  }

  await writeContextAudit(
    c,
    'account.batch_tags',
    '',
    `mode=${body.mode};accounts=${accountIds.length};tags=${tagIds.length}`,
  );

  return ok(c, { updatedAccounts: accountIds.length });
});

accountBulkRoutes.post('/export', async (c) => {
  const body = await parseJsonBody(c, exportAccountsSchema);
  await verifyAdminReauth(c, body.confirmPassword);

  let rows: StoredAccountRow[] = [];

  if (body.accountIds && body.accountIds.length > 0) {
    for (const chunk of chunkArray([...new Set(body.accountIds)], 75)) {
      const placeholders = chunk.map(() => '?').join(', ');
      const res = await c.env.DB.prepare(
        `SELECT id, email, password_enc, totp_secret_enc, region, recovery_email,
                status, note, key_version, version, created_at, updated_at, deleted_at
         FROM accounts
         WHERE deleted_at IS NULL AND id IN (${placeholders})
         ORDER BY email ASC`,
      )
        .bind(...chunk)
        .all<StoredAccountRow>();
      rows.push(...res.results);
    }
  } else {
    const { whereSql, bindings } = buildAccountWhereClause({
      tagSlug: body.tagSlug,
      untagged: body.untagged,
      region: body.region,
      status: body.status,
      q: body.q,
      trash: false,
    });
    const res = await c.env.DB.prepare(
      `SELECT a.id, a.email, a.password_enc, a.totp_secret_enc, a.region, a.recovery_email,
              a.status, a.note, a.key_version, a.version, a.created_at, a.updated_at, a.deleted_at
       FROM accounts a
       ${whereSql}
       ORDER BY a.email ASC
       LIMIT 5000`,
    )
      .bind(...bindings)
      .all<StoredAccountRow>();
    rows = res.results;
  }

  const tagMap =
    body.format === 'json'
      ? await fetchTagsByAccountIds(
          c.env,
          rows.map((r) => r.id),
        )
      : new Map();

  const decrypted = await Promise.all(
    rows.map(async (row) => {
      const [password, totpSecret] = await Promise.all([
        decryptField(row.password_enc, accountAad(row.id, 'password'), c.env.MASTER_ENCRYPTION_KEY),
        row.totp_secret_enc
          ? decryptField(row.totp_secret_enc, accountAad(row.id, 'totp'), c.env.MASTER_ENCRYPTION_KEY)
          : Promise.resolve(''),
      ]);
      return { row, password, totpSecret };
    }),
  );

  await writeContextAudit(
    c,
    'account.export',
    '',
    `format=${body.format};count=${decrypted.length}`,
  );

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  if (body.format === 'json') {
    const content = JSON.stringify(
      decrypted.map(({ row, password, totpSecret }) => ({
        email: row.email,
        password,
        totpSecret,
        region: row.region,
        recoveryEmail: row.recovery_email,
        status: row.status,
        note: row.note,
        tags: (tagMap.get(row.id) ?? []).map((t: { name: string }) => t.name),
      })),
      null,
      2,
    );
    return ok(c, {
      format: 'json',
      filename: `gmail-vault-export-${stamp}.json`,
      count: decrypted.length,
      content,
    });
  }

  const content = decrypted
    .map(({ row, password, totpSecret }) =>
      formatAccountLine({
        email: row.email,
        password,
        totpSecret,
        region: row.region,
        recoveryEmail: row.recovery_email,
        note: row.note,
        lineFormat: body.lineFormat,
        includeRecoveryEmail: body.includeRecoveryEmail,
      }),
    )
    .join('\n');

  return ok(c, {
    format: 'lines',
    filename: `gmail-vault-export-${stamp}.txt`,
    count: decrypted.length,
    content,
  });
});
