import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { sha256Hex, verifyPassword } from '../lib/crypto';
import { AppError } from '../lib/response';
import type { AppEnv } from '../types';

export const SESSION_COOKIE_NAME = 'gv_session';
export const SESSION_TTL_SECONDS = 24 * 60 * 60;
const LAST_SEEN_UPDATE_INTERVAL_MS = 5 * 60 * 1000;

function isSecureCookie(c: Context<AppEnv>): boolean {
  const protocol = new URL(c.req.url).protocol;
  return c.env.APP_ENV !== 'development' || protocol === 'https:';
}

export function setSessionCookie(c: Context<AppEnv>, token: string): void {
  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isSecureCookie(c),
    sameSite: 'Strict',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: isSecureCookie(c),
    sameSite: 'Strict',
    path: '/',
  });
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (!rawToken || rawToken.length < 24 || rawToken.length > 256) {
    throw new AppError(401, 'UNAUTHORIZED', '请先登录管理员账号');
  }

  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();
  const row = await c.env.DB.prepare(
    `SELECT s.id AS session_id, s.expires_at, s.last_seen_at, a.id AS admin_id, a.username
     FROM sessions s
     INNER JOIN admins a ON a.id = s.admin_id
     WHERE s.token_hash = ?`,
  )
    .bind(tokenHash)
    .first<{
      session_id: string;
      expires_at: number;
      last_seen_at: number;
      admin_id: string;
      username: string;
    }>();

  if (!row || row.expires_at <= now) {
    clearSessionCookie(c);
    if (row) {
      await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(row.session_id).run();
    }
    throw new AppError(401, 'SESSION_EXPIRED', '登录已过期，请重新登录');
  }

  if (now - row.last_seen_at > LAST_SEEN_UPDATE_INTERVAL_MS) {
    await c.env.DB.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?')
      .bind(now, row.session_id)
      .run();
  }

  c.set('admin', {
    id: row.admin_id,
    username: row.username,
    sessionId: row.session_id,
  });

  await next();
};

export async function verifyAdminReauth(
  c: Context<AppEnv>,
  confirmPassword: string,
): Promise<void> {
  const admin = c.get('admin');
  const row = await c.env.DB.prepare('SELECT password_hash FROM admins WHERE id = ?')
    .bind(admin.id)
    .first<{ password_hash: string }>();

  if (!row) {
    throw new AppError(401, 'UNAUTHORIZED', '管理员账号不存在');
  }

  const valid = await verifyPassword(confirmPassword, row.password_hash);
  if (!valid) {
    throw new AppError(403, 'INVALID_CONFIRM_PASSWORD', '管理员二次验证密码错误');
  }
}
