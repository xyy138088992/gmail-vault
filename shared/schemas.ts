import { z } from 'zod';
import {
  ACCOUNT_STATUSES,
  BATCH_TAG_MODES,
  IMPORT_DELIMITER_IDS,
  IMPORT_FORMAT_IDS,
  IMPORT_STRATEGIES,
} from './types';

export const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, '颜色格式须为 #RRGGBB');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('邮箱格式无效')
  .max(254, '邮箱过长');

export const optionalEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, '辅助邮箱过长')
  .refine((val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), '辅助邮箱格式无效');

export const regionSchema = z
  .string()
  .trim()
  .toUpperCase()
  .max(32, '地区码最多 32 字符')
  .regex(/^[A-Z0-9_-]*$/, '地区码仅支持字母、数字、下划线与横杠');

export const loginSchema = z.object({
  username: z.string().trim().min(1, '请输入管理员账号').max(64),
  password: z.string().min(1, '请输入管理员密码').max(256),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, '请输入当前密码').max(256),
  newPassword: z.string().min(8, '新密码至少 8 位').max(256),
});

export const createTagSchema = z.object({
  name: z.string().trim().min(1, '标签名不能为空').max(40, '标签名最多 40 字符'),
  color: hexColorSchema.default('#6366F1'),
  icon: z.string().trim().min(1).max(32).default('tag'),
  description: z.string().trim().max(200, '描述最多 200 字符').default(''),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

export const updateTagSchema = z.object({
  name: z.string().trim().min(1, '标签名不能为空').max(40, '标签名最多 40 字符').optional(),
  color: hexColorSchema.optional(),
  icon: z.string().trim().min(1).max(32).optional(),
  description: z.string().trim().max(200, '描述最多 200 字符').optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

export const createAccountSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, '密码不能为空').max(512, '密码最多 512 字符'),
  totpSecret: z.string().trim().max(512, '2FA 密钥过长').default(''),
  region: regionSchema.default(''),
  recoveryEmail: optionalEmailSchema.default(''),
  status: z.enum(ACCOUNT_STATUSES).default('active'),
  note: z.string().max(4000, '备注最多 4000 字符').default(''),
  tagIds: z.array(z.string().min(1).max(64)).max(50).default([]),
});

export const updateAccountSchema = z.object({
  version: z.number().int().min(1),
  email: emailSchema.optional(),
  password: z.string().min(1, '密码不能为空').max(512).optional(),
  totpSecret: z.string().trim().max(512).optional(),
  region: regionSchema.optional(),
  recoveryEmail: optionalEmailSchema.optional(),
  status: z.enum(ACCOUNT_STATUSES).optional(),
  note: z.string().max(4000).optional(),
  tagIds: z.array(z.string().min(1).max(64)).max(50).optional(),
});

export const importPreviewSchema = z.object({
  rawText: z.string().min(1, '请粘贴或上传导入内容').max(2_000_000, '单次导入内容不能超过 2MB'),
  formatPreset: z.enum(IMPORT_FORMAT_IDS).default('auto'),
  delimiter: z.enum(IMPORT_DELIMITER_IDS).default('auto'),
  allowRecoveryEmail: z.boolean().optional(),
});

export const importCommitSchema = importPreviewSchema.extend({
  strategy: z.enum(IMPORT_STRATEGIES).default('skip'),
  tagIds: z.array(z.string().min(1).max(64)).max(50).default([]),
  defaultStatus: z.enum(ACCOUNT_STATUSES).default('active'),
});

export const batchTagsSchema = z.object({
  accountIds: z.array(z.string().min(1).max(64)).min(1, '请先选择账号').max(500),
  tagIds: z.array(z.string().min(1).max(64)).max(50),
  mode: z.enum(BATCH_TAG_MODES),
});

export const exportAccountsSchema = z.object({
  confirmPassword: z.string().min(1, '请输入管理员密码确认').max(256),
  format: z.enum(['lines', 'json']).default('lines'),
  lineFormat: z.enum(IMPORT_FORMAT_IDS).optional(),
  includeRecoveryEmail: z.boolean().default(false),
  accountIds: z.array(z.string().min(1).max(64)).max(2000).optional(),
  tagSlug: z.string().trim().max(80).optional(),
  untagged: z.boolean().optional(),
  region: z.string().trim().max(32).optional(),
  status: z.enum(ACCOUNT_STATUSES).optional(),
  q: z.string().trim().max(120).optional(),
});

export const confirmPasswordSchema = z.object({
  confirmPassword: z.string().min(1, '请输入管理员密码确认').max(256),
});

export const backupEnvelopeSchema = z.object({
  formatVersion: z.literal(1),
  createdAt: z.number().int().positive(),
  keyVersion: z.number().int().min(1),
  accountCount: z.number().int().min(0),
  tagCount: z.number().int().min(0),
  checksumSha256: z.string().regex(/^[0-9a-f]{64}$/i, '校验和格式无效'),
  iv: z.string().min(12).max(64),
  ciphertext: z.string().min(16),
});

export const restoreBackupSchema = z
  .object({
    confirmPassword: z.string().min(1, '请输入管理员密码确认').max(256),
    backupId: z.string().min(1).max(64).optional(),
    envelope: backupEnvelopeSchema.optional(),
  })
  .refine((val) => Boolean(val.backupId) !== Boolean(val.envelope), {
    message: '请二选一：指定云端 backupId 或上传本地加密备份文件',
  });

export const TAG_COLOR_PRESETS = [
  '#6366F1',
  '#22D3EE',
  '#A855F7',
  '#EC4899',
  '#10B981',
  '#F59E0B',
  '#F97316',
  '#3B82F6',
  '#EF4444',
  '#14B8A6',
] as const;

export const TAG_ICON_PRESETS = [
  'tag',
  'bookmark',
  'rocket',
  'shield',
  'globe',
  'star',
  'flame',
  'cpu',
  'briefcase',
  'key',
  'zap',
  'folder',
] as const;
