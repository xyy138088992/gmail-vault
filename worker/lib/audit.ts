import type { Context } from 'hono';
import type { AppEnv, Env } from '../types';

export function extractClientInfo(req: Request): { ip: string; userAgent: string } {
  const ip =
    req.headers.get('CF-Connecting-IP') ||
    req.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  const userAgent = (req.headers.get('User-Agent') || '').slice(0, 240);
  return { ip: ip.slice(0, 64), userAgent };
}

export async function writeAuditLog(
  env: Env,
  entry: {
    eventType: string;
    targetId?: string;
    ip?: string;
    userAgent?: string;
    detail?: string;
  },
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO audit_logs (id, event_type, target_id, ip, user_agent, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      entry.eventType,
      entry.targetId ?? '',
      entry.ip ?? '',
      (entry.userAgent ?? '').slice(0, 240),
      (entry.detail ?? '').slice(0, 500),
      Date.now(),
    )
    .run();
}

export async function writeContextAudit(
  c: Context<AppEnv>,
  eventType: string,
  targetId = '',
  detail = '',
): Promise<void> {
  await writeAuditLog(c.env, {
    eventType,
    targetId,
    ip: c.get('clientIp'),
    userAgent: c.get('userAgent'),
    detail,
  });
}
