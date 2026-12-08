export const ACCOUNT_STATUSES = ['active', 'restricted', 'suspended', 'pending'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const IMPORT_STRATEGIES = ['skip', 'overwrite', 'fill_empty'] as const;
export type ImportStrategy = (typeof IMPORT_STRATEGIES)[number];

export const IMPORT_FORMAT_IDS = [
  'auto',
  'email_pass_2fa_region',
  'email_pass_recovery_2fa_region',
  'email_pass_2fa_region_recovery',
  'email_pass_2fa_recovery_region',
  'email_pass_recovery_region_2fa',
  'email_pass_recovery_2fa',
  'email_pass_recovery_region',
  'email_pass_region_2fa',
  'email_pass_2fa',
  'email_pass_recovery',
  'email_pass',
  'email_pass_2fa_region_note',
  'email_pass_recovery_2fa_region_note',
] as const;
export type ImportFormatId = (typeof IMPORT_FORMAT_IDS)[number];

export const IMPORT_DELIMITER_IDS = [
  'auto',
  '----',
  '|',
  'tab',
  ':',
  ';',
  ',',
] as const;
export type ImportDelimiterId = (typeof IMPORT_DELIMITER_IDS)[number];

export type ImportFieldKey =
  | 'email'
  | 'password'
  | 'totpSecret'
  | 'region'
  | 'recoveryEmail'
  | 'note';

export interface ImportFormatPreset {
  id: ImportFormatId;
  label: string;
  shortLabel: string;
  fields: readonly ImportFieldKey[];
  example: string;
  featured?: boolean;
}

export const BATCH_TAG_MODES = ['add', 'remove', 'replace'] as const;
export type BatchTagMode = (typeof BATCH_TAG_MODES)[number];

export const BACKUP_TYPES = ['daily', 'manual', 'pre_restore'] as const;
export type BackupType = (typeof BACKUP_TYPES)[number];

export const HISTORY_ACTIONS = [
  'create',
  'update',
  'soft_delete',
  'restore',
  'import_overwrite',
] as const;
export type HistoryAction = (typeof HISTORY_ACTIONS)[number];

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiFailure {
  ok: false;
  error: ApiErrorBody;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface TagSummary {
  id: string;
  name: string;
  slug: string;
  color: string;
  icon: string;
}

export interface TagDTO extends TagSummary {
  description: string;
  sortOrder: number;
  accountCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface TagsOverviewDTO {
  tags: TagDTO[];
  totalCount: number;
  untaggedCount: number;
  trashCount: number;
  regions: Array<{ region: string; count: number }>;
  statusCounts: Record<AccountStatus, number>;
}

export interface AccountDTO {
  id: string;
  email: string;
  hasTotp: boolean;
  region: string;
  recoveryEmail: string;
  status: AccountStatus;
  note: string;
  version: number;
  tags: TagSummary[];
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface AccountSecretDTO {
  id: string;
  email: string;
  password: string;
  totpSecret: string;
}

export interface TotpCodeDTO {
  code: string;
  remainingSeconds: number;
  period: number;
}

export interface AccountHistoryDTO {
  id: string;
  accountId: string;
  action: HistoryAction;
  changedFields: string[];
  createdAt: number;
}

export interface AccountHistorySnapshotDTO {
  email: string;
  password: string;
  totpSecret: string;
  region: string;
  recoveryEmail: string;
  status: AccountStatus;
  note: string;
}

export interface ParsedAccountLine {
  lineNumber: number;
  rawMasked: string;
  email: string;
  password: string;
  totpSecret: string;
  region: string;
  recoveryEmail: string;
  note: string;
  detectedFormat?: ImportFormatId;
  warnings: string[];
  status: 'valid' | 'duplicate_in_input' | 'duplicate_in_db' | 'error';
  errorMessage?: string;
}

export interface ImportPreviewLineDTO {
  lineNumber: number;
  email: string;
  hasTotp: boolean;
  region: string;
  recoveryEmail: string;
  note: string;
  detectedFormat?: ImportFormatId;
  warnings: string[];
  status: ParsedAccountLine['status'];
  errorMessage?: string;
}

export interface ImportPreviewResultDTO {
  totalLines: number;
  validCount: number;
  duplicateInInputCount: number;
  duplicateInDbCount: number;
  errorCount: number;
  lines: ImportPreviewLineDTO[];
}

export interface ImportCommitResultDTO {
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: Array<{ lineNumber: number; email: string; message: string }>;
}

export interface BackupLogDTO {
  id: string;
  backupType: BackupType;
  r2Key: string;
  fileSize: number;
  accountCount: number;
  tagCount: number;
  checksumSha256: string;
  status: 'success' | 'failed';
  errorMessage: string;
  createdAt: number;
}

export interface BackupEnvelopeDTO {
  formatVersion: 1;
  createdAt: number;
  keyVersion: number;
  accountCount: number;
  tagCount: number;
  checksumSha256: string;
  iv: string;
  ciphertext: string;
}

export interface AuditLogDTO {
  id: string;
  eventType: string;
  targetId: string;
  ip: string;
  userAgent: string;
  detail: string;
  createdAt: number;
}

export interface AdminMeDTO {
  id: string;
  username: string;
  stats: {
    totalAccounts: number;
    activeAccounts: number;
    totalTags: number;
    trashAccounts: number;
    lastBackupAt: number | null;
  };
}
