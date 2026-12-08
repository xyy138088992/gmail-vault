import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

export const admins = sqliteTable('admins', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  adminId: text('admin_id')
    .notNull()
    .references(() => admins.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  ip: text('ip').notNull().default(''),
  userAgent: text('user_agent').notNull().default(''),
  expiresAt: integer('expires_at').notNull(),
  lastSeenAt: integer('last_seen_at').notNull(),
  createdAt: integer('created_at').notNull(),
});

export const loginAttempts = sqliteTable('login_attempts', {
  key: text('key').primaryKey(),
  failCount: integer('fail_count').notNull().default(0),
  firstFailAt: integer('first_fail_at').notNull(),
  lockedUntil: integer('locked_until').notNull().default(0),
});

export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordEnc: text('password_enc').notNull(),
  totpSecretEnc: text('totp_secret_enc').notNull().default(''),
  region: text('region').notNull().default(''),
  recoveryEmail: text('recovery_email').notNull().default(''),
  status: text('status').notNull().default('active'),
  note: text('note').notNull().default(''),
  keyVersion: integer('key_version').notNull().default(1),
  version: integer('version').notNull().default(1),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
});

export const tags = sqliteTable('tags', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  slug: text('slug').notNull().unique(),
  color: text('color').notNull().default('#6366F1'),
  icon: text('icon').notNull().default('tag'),
  description: text('description').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const accountTags = sqliteTable(
  'account_tags',
  {
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.tagId] })],
);

export const accountHistory = sqliteTable('account_history', {
  id: text('id').primaryKey(),
  accountId: text('account_id')
    .notNull()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  action: text('action').notNull(),
  changedFields: text('changed_fields').notNull().default('[]'),
  snapshotEnc: text('snapshot_enc').notNull(),
  keyVersion: integer('key_version').notNull().default(1),
  createdAt: integer('created_at').notNull(),
});

export const backupLogs = sqliteTable('backup_logs', {
  id: text('id').primaryKey(),
  backupType: text('backup_type').notNull(),
  r2Key: text('r2_key').notNull().unique(),
  fileSize: integer('file_size').notNull().default(0),
  accountCount: integer('account_count').notNull().default(0),
  tagCount: integer('tag_count').notNull().default(0),
  checksumSha256: text('checksum_sha256').notNull().default(''),
  status: text('status').notNull(),
  errorMessage: text('error_message').notNull().default(''),
  createdAt: integer('created_at').notNull(),
});

export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  eventType: text('event_type').notNull(),
  targetId: text('target_id').notNull().default(''),
  ip: text('ip').notNull().default(''),
  userAgent: text('user_agent').notNull().default(''),
  detail: text('detail').notNull().default(''),
  createdAt: integer('created_at').notNull(),
});
