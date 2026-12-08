import type { AccountDTO, AccountStatus, TagSummary } from '../../shared/types';
import type { Env } from '../types';
import { AppError } from './response';

export interface AccountListRow {
  id: string;
  email: string;
  has_totp: number;
  region: string;
  recovery_email: string;
  status: string;
  note: string;
  version: number;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

export interface AccountFilterInput {
  tagSlug?: string;
  tagId?: string;
  untagged?: boolean;
  region?: string;
  status?: AccountStatus;
  q?: string;
  trash?: boolean;
  accountIds?: string[];
  sort?: string;
}

const SORT_SQL_MAP: Record<string, string> = {
  updated_desc: 'a.updated_at DESC',
  updated_asc: 'a.updated_at ASC',
  created_desc: 'a.created_at DESC',
  created_asc: 'a.created_at ASC',
  email_asc: 'a.email ASC',
  email_desc: 'a.email DESC',
  region_asc: 'a.region ASC, a.email ASC',
};

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function buildAccountWhereClause(filter: AccountFilterInput): {
  whereSql: string;
  bindings: unknown[];
  orderBySql: string;
} {
  const conditions: string[] = [];
  const bindings: unknown[] = [];

  if (filter.trash) {
    conditions.push('a.deleted_at IS NOT NULL');
  } else {
    conditions.push('a.deleted_at IS NULL');
  }

  if (filter.tagSlug) {
    conditions.push(
      `EXISTS (
        SELECT 1 FROM account_tags at2
        INNER JOIN tags t2 ON t2.id = at2.tag_id
        WHERE at2.account_id = a.id AND t2.slug = ?
      )`,
    );
    bindings.push(filter.tagSlug);
  } else if (filter.tagId) {
    conditions.push(
      `EXISTS (SELECT 1 FROM account_tags at2 WHERE at2.account_id = a.id AND at2.tag_id = ?)`,
    );
    bindings.push(filter.tagId);
  } else if (filter.untagged) {
    conditions.push(`NOT EXISTS (SELECT 1 FROM account_tags at2 WHERE at2.account_id = a.id)`);
  }

  if (filter.region) {
    conditions.push('a.region = ?');
    bindings.push(filter.region.trim().toUpperCase());
  }

  if (filter.status) {
    conditions.push('a.status = ?');
    bindings.push(filter.status);
  }

  if (filter.q && filter.q.trim()) {
    const pattern = `%${escapeLikePattern(filter.q.trim().toLowerCase())}%`;
    conditions.push(
      `(LOWER(a.email) LIKE ? ESCAPE '\\' OR LOWER(a.note) LIKE ? ESCAPE '\\' OR LOWER(a.region) LIKE ? ESCAPE '\\' OR LOWER(a.recovery_email) LIKE ? ESCAPE '\\')`,
    );
    bindings.push(pattern, pattern, pattern, pattern);
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBySql = SORT_SQL_MAP[filter.sort ?? 'updated_desc'] ?? SORT_SQL_MAP.updated_desc;
  return { whereSql, bindings, orderBySql };
}

export async function fetchTagsByAccountIds(
  env: Env,
  accountIds: string[],
): Promise<Map<string, TagSummary[]>> {
  const result = new Map<string, TagSummary[]>();
  if (accountIds.length === 0) {
    return result;
  }

  for (const chunk of chunkArray(accountIds, 75)) {
    const placeholders = chunk.map(() => '?').join(', ');
    const query = await env.DB.prepare(
      `SELECT at.account_id, t.id, t.name, t.slug, t.color, t.icon
       FROM account_tags at
       INNER JOIN tags t ON t.id = at.tag_id
       WHERE at.account_id IN (${placeholders})
       ORDER BY t.sort_order ASC, t.name ASC`,
    )
      .bind(...chunk)
      .all<{
        account_id: string;
        id: string;
        name: string;
        slug: string;
        color: string;
        icon: string;
      }>();

    for (const row of query.results) {
      const list = result.get(row.account_id) ?? [];
      list.push({
        id: row.id,
        name: row.name,
        slug: row.slug,
        color: row.color,
        icon: row.icon,
      });
      result.set(row.account_id, list);
    }
  }

  return result;
}

export function mapAccountRow(row: AccountListRow, tags: TagSummary[]): AccountDTO {
  return {
    id: row.id,
    email: row.email,
    hasTotp: row.has_totp === 1,
    region: row.region,
    recoveryEmail: row.recovery_email,
    status: row.status as AccountStatus,
    note: row.note,
    version: row.version,
    tags,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export async function validateExistingTagIds(env: Env, tagIds: string[]): Promise<string[]> {
  const unique = [...new Set(tagIds.filter(Boolean))];
  if (unique.length === 0) {
    return [];
  }

  const found = new Set<string>();
  for (const chunk of chunkArray(unique, 75)) {
    const placeholders = chunk.map(() => '?').join(', ');
    const rows = await env.DB.prepare(`SELECT id FROM tags WHERE id IN (${placeholders})`)
      .bind(...chunk)
      .all<{ id: string }>();
    for (const row of rows.results) {
      found.add(row.id);
    }
  }

  if (found.size !== unique.length) {
    throw new AppError(400, 'INVALID_TAG_IDS', '包含不存在的标签 ID');
  }
  return unique;
}

export async function fetchSingleAccountDTO(env: Env, id: string): Promise<AccountDTO | null> {
  const row = await env.DB.prepare(
    `SELECT id, email, (totp_secret_enc != '') AS has_totp, region, recovery_email,
            status, note, version, created_at, updated_at, deleted_at
     FROM accounts WHERE id = ?`,
  )
    .bind(id)
    .first<AccountListRow>();

  if (!row) {
    return null;
  }
  const tagMap = await fetchTagsByAccountIds(env, [row.id]);
  return mapAccountRow(row, tagMap.get(row.id) ?? []);
}
