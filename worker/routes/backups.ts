import { Hono } from 'hono';
import { backupEnvelopeSchema, restoreBackupSchema } from '../../shared/schemas';
import type { BackupEnvelopeDTO, BackupLogDTO, BackupType } from '../../shared/types';
import { writeContextAudit } from '../lib/audit';
import { createBackup, restoreFromEnvelope } from '../lib/backup';
import { AppError, ok, parseJsonBody } from '../lib/response';
import { verifyAdminReauth } from '../middleware/auth';
import type { AppEnv } from '../types';

export const backupRoutes = new Hono<AppEnv>();

backupRoutes.get('/', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT id, backup_type, r2_key, file_size, account_count, tag_count,
            checksum_sha256, status, error_message, created_at
     FROM backup_logs
     ORDER BY created_at DESC
     LIMIT 100`,
  ).all<{
    id: string;
    backup_type: string;
    r2_key: string;
    file_size: number;
    account_count: number;
    tag_count: number;
    checksum_sha256: string;
    status: string;
    error_message: string;
    created_at: number;
  }>();

  const items: BackupLogDTO[] = rows.results.map((r) => ({
    id: r.id,
    backupType: r.backup_type as BackupType,
    r2Key: r.r2_key,
    fileSize: r.file_size,
    accountCount: r.account_count,
    tagCount: r.tag_count,
    checksumSha256: r.checksum_sha256,
    status: r.status === 'success' ? 'success' : 'failed',
    errorMessage: r.error_message,
    createdAt: r.created_at,
  }));

  return ok(c, items);
});

backupRoutes.post('/trigger', async (c) => {
  const backup = await createBackup(c.env, 'manual');
  await writeContextAudit(
    c,
    'backup.manual',
    backup.id,
    `accounts=${backup.accountCount};tags=${backup.tagCount};size=${backup.fileSize}`,
  );
  return ok(c, backup, 201);
});

backupRoutes.get('/:id/download', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare(
    `SELECT id, r2_key, status FROM backup_logs WHERE id = ?`,
  )
    .bind(id)
    .first<{ id: string; r2_key: string; status: string }>();

  if (!row || row.status !== 'success') {
    throw new AppError(404, 'BACKUP_NOT_FOUND', '未找到可用的备份记录');
  }

  const obj = await c.env.BACKUP_BUCKET.get(row.r2_key);
  if (!obj) {
    throw new AppError(404, 'BACKUP_OBJECT_MISSING', 'R2 中的备份文件不存在');
  }

  await writeContextAudit(c, 'backup.download', row.id, `key=${row.r2_key}`);
  const filename = row.r2_key.split('/').pop() || `gmail-vault-${row.id}.enc.json`;
  const text = await obj.text();

  return new Response(text, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

backupRoutes.post('/restore', async (c) => {
  const body = await parseJsonBody(c, restoreBackupSchema);
  await verifyAdminReauth(c, body.confirmPassword);

  let envelope: BackupEnvelopeDTO;
  let sourceDetail: string;

  if (body.backupId) {
    const row = await c.env.DB.prepare(
      `SELECT id, r2_key, status FROM backup_logs WHERE id = ?`,
    )
      .bind(body.backupId)
      .first<{ id: string; r2_key: string; status: string }>();

    if (!row || row.status !== 'success') {
      throw new AppError(404, 'BACKUP_NOT_FOUND', '未找到指定的可用云端备份');
    }

    const obj = await c.env.BACKUP_BUCKET.get(row.r2_key);
    if (!obj) {
      throw new AppError(404, 'BACKUP_OBJECT_MISSING', 'R2 中的备份文件不存在');
    }

    try {
      envelope = backupEnvelopeSchema.parse(JSON.parse(await obj.text()));
    } catch {
      throw new AppError(400, 'INVALID_BACKUP_FILE', '云端备份文件格式损坏');
    }
    sourceDetail = `r2:${row.id}`;
  } else {
    envelope = body.envelope!;
    sourceDetail = 'upload';
  }

  const result = await restoreFromEnvelope(c.env, envelope);
  await writeContextAudit(
    c,
    'backup.restore',
    result.preRestoreBackupId,
    `source=${sourceDetail};accounts=${result.restoredAccounts};tags=${result.restoredTags}`,
  );

  return ok(c, result);
});
