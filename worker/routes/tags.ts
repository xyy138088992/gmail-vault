import { Hono } from 'hono';
import { slugifyTagName } from '../../shared/parser';
import { createTagSchema, updateTagSchema } from '../../shared/schemas';
import type { AccountStatus, TagDTO, TagsOverviewDTO } from '../../shared/types';
import { writeContextAudit } from '../lib/audit';
import { AppError, ok, parseJsonBody } from '../lib/response';
import type { AppEnv, Env } from '../types';

async function ensureUniqueSlug(env: Env, baseName: string, excludeId?: string): Promise<string> {
  const base = slugifyTagName(baseName);
  let candidate = base;
  let suffix = 2;

  while (suffix < 100) {
    const existing = excludeId
      ? await env.DB.prepare('SELECT id FROM tags WHERE slug = ? AND id != ?')
          .bind(candidate, excludeId)
          .first<{ id: string }>()
      : await env.DB.prepare('SELECT id FROM tags WHERE slug = ?')
          .bind(candidate)
          .first<{ id: string }>();

    if (!existing) {
      return candidate;
    }
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }

  return `${base}-${crypto.randomUUID().slice(0, 6)}`;
}

export const tagRoutes = new Hono<AppEnv>();

tagRoutes.get('/', async (c) => {
  const [tagRows, totals, regionRows, statusRows] = await Promise.all([
    c.env.DB.prepare(
      `SELECT t.id, t.name, t.slug, t.color, t.icon, t.description, t.sort_order,
              t.created_at, t.updated_at,
              COUNT(CASE WHEN a.deleted_at IS NULL THEN at.account_id END) AS account_count
       FROM tags t
       LEFT JOIN account_tags at ON at.tag_id = t.id
       LEFT JOIN accounts a ON a.id = at.account_id
       GROUP BY t.id
       ORDER BY t.sort_order ASC, t.name ASC`,
    ).all<{
      id: string;
      name: string;
      slug: string;
      color: string;
      icon: string;
      description: string;
      sort_order: number;
      created_at: number;
      updated_at: number;
      account_count: number;
    }>(),
    c.env.DB.prepare(
      `SELECT
         SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) AS total_count,
         SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS trash_count,
         SUM(CASE WHEN deleted_at IS NULL AND NOT EXISTS (
           SELECT 1 FROM account_tags at WHERE at.account_id = accounts.id
         ) THEN 1 ELSE 0 END) AS untagged_count
       FROM accounts`,
    ).first<{
      total_count: number | null;
      trash_count: number | null;
      untagged_count: number | null;
    }>(),
    c.env.DB.prepare(
      `SELECT region, COUNT(*) AS cnt
       FROM accounts
       WHERE deleted_at IS NULL AND region != ''
       GROUP BY region
       ORDER BY cnt DESC, region ASC`,
    ).all<{ region: string; cnt: number }>(),
    c.env.DB.prepare(
      `SELECT status, COUNT(*) AS cnt
       FROM accounts
       WHERE deleted_at IS NULL
       GROUP BY status`,
    ).all<{ status: string; cnt: number }>(),
  ]);

  const statusCounts: Record<AccountStatus, number> = {
    active: 0,
    restricted: 0,
    suspended: 0,
    pending: 0,
  };
  for (const row of statusRows.results) {
    if (row.status in statusCounts) {
      statusCounts[row.status as AccountStatus] = row.cnt;
    }
  }

  const tags: TagDTO[] = tagRows.results.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    color: r.color,
    icon: r.icon,
    description: r.description,
    sortOrder: r.sort_order,
    accountCount: r.account_count,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const payload: TagsOverviewDTO = {
    tags,
    totalCount: totals?.total_count ?? 0,
    untaggedCount: totals?.untagged_count ?? 0,
    trashCount: totals?.trash_count ?? 0,
    regions: regionRows.results.map((r) => ({ region: r.region, count: r.cnt })),
    statusCounts,
  };
  return ok(c, payload);
});

tagRoutes.post('/', async (c) => {
  const body = await parseJsonBody(c, createTagSchema);
  const dup = await c.env.DB.prepare('SELECT id FROM tags WHERE name = ? COLLATE NOCASE')
    .bind(body.name)
    .first<{ id: string }>();

  if (dup) {
    throw new AppError(409, 'TAG_EXISTS', `标签「${body.name}」已存在`);
  }

  const id = crypto.randomUUID();
  const slug = await ensureUniqueSlug(c.env, body.name);
  const now = Date.now();

  await c.env.DB.prepare(
    `INSERT INTO tags (id, name, slug, color, icon, description, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, body.name, slug, body.color, body.icon, body.description, body.sortOrder, now, now)
    .run();

  await writeContextAudit(c, 'tag.create', id, `name=${body.name}`);

  const dto: TagDTO = {
    id,
    name: body.name,
    slug,
    color: body.color,
    icon: body.icon,
    description: body.description,
    sortOrder: body.sortOrder,
    accountCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  return ok(c, dto, 201);
});

tagRoutes.patch('/:id', async (c) => {
  const id = c.req.param('id');
  const body = await parseJsonBody(c, updateTagSchema);

  const existing = await c.env.DB.prepare(
    'SELECT id, name, slug, color, icon, description, sort_order, created_at FROM tags WHERE id = ?',
  )
    .bind(id)
    .first<{
      id: string;
      name: string;
      slug: string;
      color: string;
      icon: string;
      description: string;
      sort_order: number;
      created_at: number;
    }>();

  if (!existing) {
    throw new AppError(404, 'TAG_NOT_FOUND', '标签不存在');
  }

  let nextName = existing.name;
  let nextSlug = existing.slug;
  if (body.name !== undefined && body.name !== existing.name) {
    const dup = await c.env.DB.prepare(
      'SELECT id FROM tags WHERE name = ? COLLATE NOCASE AND id != ?',
    )
      .bind(body.name, id)
      .first<{ id: string }>();
    if (dup) {
      throw new AppError(409, 'TAG_EXISTS', `标签「${body.name}」已存在`);
    }
    nextName = body.name;
    nextSlug = await ensureUniqueSlug(c.env, body.name, id);
  }

  const nextColor = body.color ?? existing.color;
  const nextIcon = body.icon ?? existing.icon;
  const nextDesc = body.description ?? existing.description;
  const nextSort = body.sortOrder ?? existing.sort_order;
  const now = Date.now();

  await c.env.DB.prepare(
    `UPDATE tags
     SET name = ?, slug = ?, color = ?, icon = ?, description = ?, sort_order = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(nextName, nextSlug, nextColor, nextIcon, nextDesc, nextSort, now, id)
    .run();

  const countRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM account_tags at
     INNER JOIN accounts a ON a.id = at.account_id
     WHERE at.tag_id = ? AND a.deleted_at IS NULL`,
  )
    .bind(id)
    .first<{ cnt: number }>();

  await writeContextAudit(c, 'tag.update', id, `name=${nextName}`);

  const dto: TagDTO = {
    id,
    name: nextName,
    slug: nextSlug,
    color: nextColor,
    icon: nextIcon,
    description: nextDesc,
    sortOrder: nextSort,
    accountCount: countRow?.cnt ?? 0,
    createdAt: existing.created_at,
    updatedAt: now,
  };
  return ok(c, dto);
});

tagRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT id, name FROM tags WHERE id = ?')
    .bind(id)
    .first<{ id: string; name: string }>();

  if (!existing) {
    throw new AppError(404, 'TAG_NOT_FOUND', '标签不存在');
  }

  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM account_tags WHERE tag_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM tags WHERE id = ?').bind(id),
  ]);

  await writeContextAudit(c, 'tag.delete', id, `name=${existing.name}`);
  return ok(c, { deleted: true, id });
});
