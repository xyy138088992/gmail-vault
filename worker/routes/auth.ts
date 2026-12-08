import { Hono } from 'hono';
import { changePasswordSchema, loginSchema } from '../../shared/schemas';
import type { AdminMeDTO } from '../../shared/types';
import { writeContextAudit } from '../lib/audit';
import { hashPassword, randomToken, sha256Hex, verifyPassword } from '../lib/crypto';
import { AppError, ok, parseJsonBody } from '../lib/response';
import {
  clearSessionCookie,
  requireAuth,
  SESSION_TTL_SECONDS,
  setSessionCookie,
} from '../middleware/auth';
import type { AppEnv, Env } from '../types';

const MAX_LOGIN_FAILS = 5;
const LOCK_WINDOW_MS = 15 * 60 * 1000;

async function ensureBootstrapAdmin(env: Env): Promise<void> {
  const existing = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM admins').first<{ cnt: number }>();
  if (existing && existing.cnt > 0) {
    return;
  }

  const username = env.ADMIN_USERNAME?.trim();
  const passwordHash = env.ADMIN_PASSWORD_HASH?.trim();
  if (!username || !passwordHash) {
    throw new AppError(
      500,
      'ADMIN_NOT_CONFIGURED',
      '尚未配置初始管理员密钥（ADMIN_USERNAME / ADMIN_PASSWORD_HASH）',
    );
  }

  const now = Date.now();
  await env.DB.prepare(
    `INSERT OR IGNORE INTO admins (id, username, password_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(crypto.randomUUID(), username, passwordHash, now, now)
    .run();
}

async function checkLoginLocked(env: Env, keys: string[], now: number): Promise<number> {
  let maxRetryAfter = 0;
  for (const key of keys) {
    const row = await env.DB.prepare(
      'SELECT fail_count, first_fail_at, locked_until FROM login_attempts WHERE key = ?',
    )
      .bind(key)
      .first<{ fail_count: number; first_fail_at: number; locked_until: number }>();

    if (row && row.locked_until > now) {
      const retry = Math.ceil((row.locked_until - now) / 1000);
      if (retry > maxRetryAfter) {
        maxRetryAfter = retry;
      }
    }
  }
  return maxRetryAfter;
}

async function recordLoginFailure(env: Env, keys: string[], now: number): Promise<void> {
  for (const key of keys) {
    const row = await env.DB.prepare(
      'SELECT fail_count, first_fail_at FROM login_attempts WHERE key = ?',
    )
      .bind(key)
      .first<{ fail_count: number; first_fail_at: number }>();

    const withinWindow = row && now - row.first_fail_at <= LOCK_WINDOW_MS;
    const nextCount = withinWindow ? row.fail_count + 1 : 1;
    const firstFailAt = withinWindow ? row.first_fail_at : now;
    const lockedUntil = nextCount >= MAX_LOGIN_FAILS ? now + LOCK_WINDOW_MS : 0;

    await env.DB.prepare(
      `INSERT INTO login_attempts (key, fail_count, first_fail_at, locked_until)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         fail_count = excluded.fail_count,
         first_fail_at = excluded.first_fail_at,
         locked_until = excluded.locked_until`,
    )
      .bind(key, nextCount, firstFailAt, lockedUntil)
      .run();
  }
}

async function clearLoginFailures(env: Env, keys: string[]): Promise<void> {
  await env.DB.batch(
    keys.map((key) => env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key)),
  );
}

export const authRoutes = new Hono<AppEnv>();

authRoutes.post('/login', async (c) => {
  await ensureBootstrapAdmin(c.env);
  const body = await parseJsonBody(c, loginSchema);
  const now = Date.now();
  const ip = c.get('clientIp');
  const attemptKeys = [`ip:${ip}`, `user:${body.username.toLowerCase()}`];

  const retryAfter = await checkLoginLocked(c.env, attemptKeys, now);
  if (retryAfter > 0) {
    c.header('Retry-After', String(retryAfter));
    await writeContextAudit(c, 'auth.login_locked', '', `username=${body.username}`);
    throw new AppError(
      429,
      'TOO_MANY_ATTEMPTS',
      `登录失败次数过多，请在 ${Math.ceil(retryAfter / 60)} 分钟后重试`,
      { retryAfterSeconds: retryAfter },
    );
  }

  const admin = await c.env.DB.prepare(
    'SELECT id, username, password_hash FROM admins WHERE LOWER(username) = LOWER(?)',
  )
    .bind(body.username)
    .first<{ id: string; username: string; password_hash: string }>();

  const valid = admin ? await verifyPassword(body.password, admin.password_hash) : false;
  if (!admin || !valid) {
    await recordLoginFailure(c.env, attemptKeys, now);
    await writeContextAudit(c, 'auth.login_failed', '', `username=${body.username}`);
    throw new AppError(401, 'INVALID_CREDENTIALS', '管理员账号或密码错误');
  }

  await clearLoginFailures(c.env, attemptKeys);
  await c.env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now).run();

  const rawToken = randomToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const sessionId = crypto.randomUUID();
  const expiresAt = now + SESSION_TTL_SECONDS * 1000;

  await c.env.DB.prepare(
    `INSERT INTO sessions (id, admin_id, token_hash, ip, user_agent, expires_at, last_seen_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(sessionId, admin.id, tokenHash, ip, c.get('userAgent'), expiresAt, now, now)
    .run();

  setSessionCookie(c, rawToken);
  await writeContextAudit(c, 'auth.login_success', admin.id, `username=${admin.username}`);

  return ok(c, { id: admin.id, username: admin.username, expiresAt });
});

authRoutes.post('/logout', requireAuth, async (c) => {
  const admin = c.get('admin');
  await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(admin.sessionId).run();
  clearSessionCookie(c);
  await writeContextAudit(c, 'auth.logout', admin.id);
  return ok(c, { loggedOut: true });
});

authRoutes.get('/me', requireAuth, async (c) => {
  const admin = c.get('admin');
  const [accountCounts, tagCount, lastBackup] = await Promise.all([
    c.env.DB.prepare(
      `SELECT
         SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) AS total_accounts,
         SUM(CASE WHEN deleted_at IS NULL AND status = 'active' THEN 1 ELSE 0 END) AS active_accounts,
         SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS trash_accounts
       FROM accounts`,
    ).first<{
      total_accounts: number | null;
      active_accounts: number | null;
      trash_accounts: number | null;
    }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM tags').first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT created_at FROM backup_logs WHERE status = 'success' ORDER BY created_at DESC LIMIT 1`,
    ).first<{ created_at: number }>(),
  ]);

  const payload: AdminMeDTO = {
    id: admin.id,
    username: admin.username,
    stats: {
      totalAccounts: accountCounts?.total_accounts ?? 0,
      activeAccounts: accountCounts?.active_accounts ?? 0,
      totalTags: tagCount?.cnt ?? 0,
      trashAccounts: accountCounts?.trash_accounts ?? 0,
      lastBackupAt: lastBackup?.created_at ?? null,
    },
  };
  return ok(c, payload);
});

authRoutes.post('/change-password', requireAuth, async (c) => {
  const admin = c.get('admin');
  const body = await parseJsonBody(c, changePasswordSchema);

  const row = await c.env.DB.prepare('SELECT password_hash FROM admins WHERE id = ?')
    .bind(admin.id)
    .first<{ password_hash: string }>();

  if (!row || !(await verifyPassword(body.currentPassword, row.password_hash))) {
    throw new AppError(403, 'INVALID_CURRENT_PASSWORD', '当前密码错误');
  }

  if (body.currentPassword === body.newPassword) {
    throw new AppError(400, 'SAME_PASSWORD', '新密码不能与当前密码相同');
  }

  const newHash = await hashPassword(body.newPassword);
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE admins SET password_hash = ?, updated_at = ? WHERE id = ?').bind(
      newHash,
      now,
      admin.id,
    ),
    c.env.DB.prepare('DELETE FROM sessions WHERE admin_id = ?').bind(admin.id),
  ]);

  clearSessionCookie(c);
  await writeContextAudit(c, 'auth.change_password', admin.id, 'revoked_all_sessions=true');

  return ok(c, { changed: true, requireRelogin: true });
});
