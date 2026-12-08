import { Hono } from 'hono';
import type { AuditLogDTO } from '../../shared/types';
import { buildPaginationMeta, ok } from '../lib/response';
import type { AppEnv } from '../types';

export const auditRoutes = new Hono<AppEnv>();

auditRoutes.get('/', async (c) => {
  const page = Math.max(1, Number(c.req.query('page') || 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(c.req.query('pageSize') || 30) || 30));
  const eventType = c.req.query('eventType')?.trim();

  const whereSql = eventType ? 'WHERE event_type = ?' : '';
  const bindings = eventType ? [eventType] : [];

  const countRow = await c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${whereSql}`)
    .bind(...bindings)
    .first<{ cnt: number }>();
  const total = countRow?.cnt ?? 0;

  const rows = await c.env.DB.prepare(
    `SELECT id, event_type, target_id, ip, user_agent, detail, created_at
     FROM audit_logs
     ${whereSql}
     ORDER BY created_at DESC
     LIMIT ? OFFSET ?`,
  )
    .bind(...bindings, pageSize, (page - 1) * pageSize)
    .all<{
      id: string;
      event_type: string;
      target_id: string;
      ip: string;
      user_agent: string;
      detail: string;
      created_at: number;
    }>();

  const items: AuditLogDTO[] = rows.results.map((r) => ({
    id: r.id,
    eventType: r.event_type,
    targetId: r.target_id,
    ip: r.ip,
    userAgent: r.user_agent,
    detail: r.detail,
    createdAt: r.created_at,
  }));

  return ok(c, items, 200, buildPaginationMeta(page, pageSize, total));
});
