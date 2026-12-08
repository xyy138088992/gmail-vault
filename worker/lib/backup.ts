import { z } from 'zod';
import { backupEnvelopeSchema } from '../../shared/schemas';
import type { BackupEnvelopeDTO, BackupLogDTO, BackupType } from '../../shared/types';
import type { Env } from '../types';
import { chunkArray } from './accounts-query';
import { writeAuditLog } from './audit';
import { CURRENT_KEY_VERSION, decryptRawPayload, encryptRawPayload, sha256Hex } from './crypto';
import { AppError } from './response';

const BACKUP_AAD = 'backup:v1';

const backupTagRowSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  slug: z.string().min(1),
  color: z.string().min(1),
  icon: z.string().min(1),
  description: z.string(),
  sort_order: z.number().int(),
  created_at: z.number().int(),
  updated_at: z.number().int(),
});

const backupAccountRowSchema = z.object({
  id: z.string().min(1),
  email: z.string().min(1),
  password_enc: z.string().min(1),
  totp_secret_enc: z.string(),
  region: z.string(),
  recovery_email: z.string(),
  status: z.enum(['active', 'restricted', 'suspended', 'pending']),
  note: z.string(),
  key_version: z.number().int(),
  version: z.number().int(),
  created_at: z.number().int(),
  updated_at: z.number().int(),
  deleted_at: z.number().int().nullable(),
});

const backupAccountTagRowSchema = z.object({
  account_id: z.string().min(1),
  tag_id: z.string().min(1),
  created_at: z.number().int(),
});

const backupHistoryRowSchema = z.object({
  id: z.string().min(1),
  account_id: z.string().min(1),
  action: z.enum(['create', 'update', 'soft_delete', 'restore', 'import_overwrite']),
  changed_fields: z.string(),
  snapshot_enc: z.string().min(1),
  key_version: z.number().int(),
  created_at: z.number().int(),
});

const backupPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: z.number().int(),
  tags: z.array(backupTagRowSchema),
  accounts: z.array(backupAccountRowSchema),
  accountTags: z.array(backupAccountTagRowSchema),
  accountHistory: z.array(backupHistoryRowSchema),
});

type BackupPayload = z.infer<typeof backupPayloadSchema>;

function folderForType(type: BackupType): string {
  if (type === 'pre_restore') return 'pre-restore';
  return type;
}

export async function createBackup(env: Env, backupType: BackupType): Promise<BackupLogDTO> {
  const id = crypto.randomUUID();
  const now = Date.now();
  const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
  const r2Key = `backups/${folderForType(backupType)}/${stamp}-${id.slice(0, 8)}.enc.json`;

  try {
    const [tagRows, accountRows, linkRows, historyRows] = await Promise.all([
      env.DB.prepare(
        `SELECT id, name, slug, color, icon, description, sort_order, created_at, updated_at
         FROM tags ORDER BY created_at ASC`,
      ).all<BackupPayload['tags'][number]>(),
      env.DB.prepare(
        `SELECT id, email, password_enc, totp_secret_enc, region, recovery_email,
                status, note, key_version, version, created_at, updated_at, deleted_at
         FROM accounts ORDER BY created_at ASC`,
      ).all<BackupPayload['accounts'][number]>(),
      env.DB.prepare(
        `SELECT account_id, tag_id, created_at FROM account_tags ORDER BY created_at ASC`,
      ).all<BackupPayload['accountTags'][number]>(),
      env.DB.prepare(
        `SELECT id, account_id, action, changed_fields, snapshot_enc, key_version, created_at
         FROM account_history ORDER BY created_at ASC`,
      ).all<BackupPayload['accountHistory'][number]>(),
    ]);

    const payload: BackupPayload = {
      schemaVersion: 1,
      exportedAt: now,
      tags: tagRows.results,
      accounts: accountRows.results,
      accountTags: linkRows.results,
      accountHistory: historyRows.results,
    };

    const plaintext = JSON.stringify(payload);
    const checksumSha256 = await sha256Hex(plaintext);
    const encrypted = await encryptRawPayload(plaintext, BACKUP_AAD, env.MASTER_ENCRYPTION_KEY);

    const envelope: BackupEnvelopeDTO = {
      formatVersion: 1,
      createdAt: now,
      keyVersion: CURRENT_KEY_VERSION,
      accountCount: payload.accounts.length,
      tagCount: payload.tags.length,
      checksumSha256,
      iv: encrypted.iv,
      ciphertext: encrypted.ciphertext,
    };

    const serialized = JSON.stringify(envelope);
    const fileSize = new TextEncoder().encode(serialized).byteLength;

    await env.BACKUP_BUCKET.put(r2Key, serialized, {
      httpMetadata: {
        contentType: 'application/json; charset=utf-8',
      },
      customMetadata: {
        backupType,
        checksumSha256,
        accountCount: String(envelope.accountCount),
        tagCount: String(envelope.tagCount),
      },
    });

    await env.DB.prepare(
      `INSERT INTO backup_logs (
         id, backup_type, r2_key, file_size, account_count, tag_count,
         checksum_sha256, status, error_message, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'success', '', ?)`,
    )
      .bind(
        id,
        backupType,
        r2Key,
        fileSize,
        envelope.accountCount,
        envelope.tagCount,
        checksumSha256,
        now,
      )
      .run();

    return {
      id,
      backupType,
      r2Key,
      fileSize,
      accountCount: envelope.accountCount,
      tagCount: envelope.tagCount,
      checksumSha256,
      status: 'success',
      errorMessage: '',
      createdAt: now,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message.slice(0, 300) : '未知备份错误';
    await env.DB.prepare(
      `INSERT INTO backup_logs (
         id, backup_type, r2_key, file_size, account_count, tag_count,
         checksum_sha256, status, error_message, created_at
       ) VALUES (?, ?, ?, 0, 0, 0, '', 'failed', ?, ?)`,
    )
      .bind(id, backupType, r2Key, message, now)
      .run();
    throw err;
  }
}

export async function pruneDailyBackups(env: Env): Promise<{ deletedCount: number }> {
  const rows = await env.DB.prepare(
    `SELECT id, r2_key, created_at
     FROM backup_logs
     WHERE backup_type = 'daily' AND status = 'success'
     ORDER BY created_at DESC`,
  ).all<{ id: string; r2_key: string; created_at: number }>();

  const keepIds = new Set<string>();
  const keptWeeks = new Set<string>();
  const keptMonths = new Set<string>();

  rows.results.forEach((row, index) => {
    if (index < 7) {
      keepIds.add(row.id);
      return;
    }

    const dt = new Date(row.created_at);
    const monthKey = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    if (dt.getUTCDate() === 1 && !keptMonths.has(monthKey) && keptMonths.size < 6) {
      keptMonths.add(monthKey);
      keepIds.add(row.id);
      return;
    }

    const weekKey = `${dt.getUTCFullYear()}-W${getUtcWeekNumber(dt)}`;
    if (dt.getUTCDay() === 0 && !keptWeeks.has(weekKey) && keptWeeks.size < 4) {
      keptWeeks.add(weekKey);
      keepIds.add(row.id);
    }
  });

  const expired = rows.results.filter((r) => !keepIds.has(r.id));
  if (expired.length === 0) {
    return { deletedCount: 0 };
  }

  for (const item of expired) {
    await env.BACKUP_BUCKET.delete(item.r2_key);
  }
  for (const batch of chunkArray(expired, 40)) {
    await env.DB.batch(
      batch.map((item) => env.DB.prepare('DELETE FROM backup_logs WHERE id = ?').bind(item.id)),
    );
  }

  return { deletedCount: expired.length };
}

function getUtcWeekNumber(date: Date): string {
  const tmp = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return String(week).padStart(2, '0');
}

export async function restoreFromEnvelope(
  env: Env,
  rawEnvelope: BackupEnvelopeDTO,
): Promise<{
  preRestoreBackupId: string;
  restoredAccounts: number;
  restoredTags: number;
  restoredHistory: number;
}> {
  const envelope = backupEnvelopeSchema.parse(rawEnvelope);
  const plaintext = await decryptRawPayload(
    envelope.iv,
    envelope.ciphertext,
    BACKUP_AAD,
    env.MASTER_ENCRYPTION_KEY,
  );

  const actualChecksum = await sha256Hex(plaintext);
  if (actualChecksum.toLowerCase() !== envelope.checksumSha256.toLowerCase()) {
    throw new AppError(400, 'CHECKSUM_MISMATCH', '备份文件 SHA-256 校验失败，已中止恢复');
  }

  let parsedPayload: BackupPayload;
  try {
    parsedPayload = backupPayloadSchema.parse(JSON.parse(plaintext));
  } catch {
    throw new AppError(400, 'INVALID_BACKUP_PAYLOAD', '备份数据结构无效，已中止恢复');
  }

  // Always snapshot current database before destructive restore.
  const preRestore = await createBackup(env, 'pre_restore');

  const statements: D1PreparedStatement[] = [
    env.DB.prepare('DELETE FROM account_tags'),
    env.DB.prepare('DELETE FROM account_history'),
    env.DB.prepare('DELETE FROM accounts'),
    env.DB.prepare('DELETE FROM tags'),
  ];

  for (const tag of parsedPayload.tags) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO tags (id, name, slug, color, icon, description, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        tag.id,
        tag.name,
        tag.slug,
        tag.color,
        tag.icon,
        tag.description,
        tag.sort_order,
        tag.created_at,
        tag.updated_at,
      ),
    );
  }

  for (const acc of parsedPayload.accounts) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO accounts (
           id, email, password_enc, totp_secret_enc, region, recovery_email,
           status, note, key_version, version, created_at, updated_at, deleted_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        acc.id,
        acc.email,
        acc.password_enc,
        acc.totp_secret_enc,
        acc.region,
        acc.recovery_email,
        acc.status,
        acc.note,
        acc.key_version,
        acc.version,
        acc.created_at,
        acc.updated_at,
        acc.deleted_at,
      ),
    );
  }

  for (const link of parsedPayload.accountTags) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO account_tags (account_id, tag_id, created_at) VALUES (?, ?, ?)`,
      ).bind(link.account_id, link.tag_id, link.created_at),
    );
  }

  for (const hist of parsedPayload.accountHistory) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO account_history (
           id, account_id, action, changed_fields, snapshot_enc, key_version, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        hist.id,
        hist.account_id,
        hist.action,
        hist.changed_fields,
        hist.snapshot_enc,
        hist.key_version,
        hist.created_at,
      ),
    );
  }

  if (statements.length <= 100) {
    await env.DB.batch(statements);
  } else {
    for (const batch of chunkArray(statements, 40)) {
      await env.DB.batch(batch);
    }
  }

  return {
    preRestoreBackupId: preRestore.id,
    restoredAccounts: parsedPayload.accounts.length,
    restoredTags: parsedPayload.tags.length,
    restoredHistory: parsedPayload.accountHistory.length,
  };
}

export async function runScheduledBackup(env: Env): Promise<void> {
  const created = await createBackup(env, 'daily');
  const pruned = await pruneDailyBackups(env);
  await writeAuditLog(env, {
    eventType: 'backup.cron_daily',
    targetId: created.id,
    detail: `accounts=${created.accountCount};tags=${created.tagCount};size=${created.fileSize};pruned=${pruned.deletedCount}`,
  });
}
