import type {
  AccountDTO,
  AccountHistoryDTO,
  AccountHistorySnapshotDTO,
  AccountSecretDTO,
  AccountStatus,
  AdminMeDTO,
  AuditLogDTO,
  BackupEnvelopeDTO,
  BackupLogDTO,
  BatchTagMode,
  ImportCommitResultDTO,
  ImportDelimiterId,
  ImportFormatId,
  ImportPreviewResultDTO,
  ImportStrategy,
  TagDTO,
  TagsOverviewDTO,
  TotpCodeDTO,
} from '@shared/types';
import { apiRequest } from './client';

export const authApi = {
  login: (username: string, password: string) =>
    apiRequest<{ id: string; username: string; expiresAt: number }>('/api/auth/login', {
      method: 'POST',
      body: { username, password },
      skipAuthRedirect: true,
    }),
  logout: () => apiRequest<{ loggedOut: boolean }>('/api/auth/logout', { method: 'POST' }),
  me: (skipAuthRedirect = false) =>
    apiRequest<AdminMeDTO>('/api/auth/me', { skipAuthRedirect }),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiRequest<{ changed: boolean; requireRelogin: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    }),
};

export const tagsApi = {
  overview: () => apiRequest<TagsOverviewDTO>('/api/tags'),
  create: (body: {
    name: string;
    color: string;
    icon: string;
    description: string;
    sortOrder?: number;
  }) => apiRequest<TagDTO>('/api/tags', { method: 'POST', body }),
  update: (
    id: string,
    body: {
      name?: string;
      color?: string;
      icon?: string;
      description?: string;
      sortOrder?: number;
    },
  ) => apiRequest<TagDTO>(`/api/tags/${id}`, { method: 'PATCH', body }),
  remove: (id: string) => apiRequest<{ deleted: boolean; id: string }>(`/api/tags/${id}`, { method: 'DELETE' }),
};

export const accountsApi = {
  list: (query: {
    page?: number;
    pageSize?: number;
    tag?: string;
    untagged?: boolean;
    region?: string;
    status?: AccountStatus | '';
    q?: string;
    trash?: boolean;
    sort?: string;
  }) =>
    apiRequest<AccountDTO[]>('/api/accounts', {
      query: {
        ...query,
        status: query.status || undefined,
      },
    }),
  create: (body: {
    email: string;
    password: string;
    totpSecret: string;
    region: string;
    recoveryEmail: string;
    status: AccountStatus;
    note: string;
    tagIds: string[];
  }) => apiRequest<AccountDTO>('/api/accounts', { method: 'POST', body }),
  update: (
    id: string,
    body: {
      version: number;
      email?: string;
      password?: string;
      totpSecret?: string;
      region?: string;
      recoveryEmail?: string;
      status?: AccountStatus;
      note?: string;
      tagIds?: string[];
    },
  ) => apiRequest<AccountDTO>(`/api/accounts/${id}`, { method: 'PATCH', body }),
  softDelete: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/accounts/${id}`, { method: 'DELETE' }),
  permanentDelete: (id: string, confirmPassword: string) =>
    apiRequest<{ deleted: boolean; permanent: boolean }>(`/api/accounts/${id}`, {
      method: 'DELETE',
      query: { permanent: true },
      body: { confirmPassword },
    }),
  restore: (id: string) =>
    apiRequest<AccountDTO>(`/api/accounts/${id}/restore`, { method: 'POST' }),
  secret: (id: string) => apiRequest<AccountSecretDTO>(`/api/accounts/${id}/secret`),
  totp: (id: string) => apiRequest<TotpCodeDTO>(`/api/accounts/${id}/totp`),
  history: (id: string) => apiRequest<AccountHistoryDTO[]>(`/api/accounts/${id}/history`),
  historySnapshot: (id: string, historyId: string) =>
    apiRequest<AccountHistorySnapshotDTO>(`/api/accounts/${id}/history/${historyId}`),
  importPreview: (
    rawText: string,
    formatPreset: ImportFormatId,
    delimiter: ImportDelimiterId,
  ) =>
    apiRequest<ImportPreviewResultDTO>('/api/accounts/import/preview', {
      method: 'POST',
      body: { rawText, formatPreset, delimiter },
    }),
  importCommit: (body: {
    rawText: string;
    formatPreset: ImportFormatId;
    delimiter: ImportDelimiterId;
    strategy: ImportStrategy;
    tagIds: string[];
    defaultStatus: AccountStatus;
  }) => apiRequest<ImportCommitResultDTO>('/api/accounts/import/commit', { method: 'POST', body }),
  batchTags: (accountIds: string[], tagIds: string[], mode: BatchTagMode) =>
    apiRequest<{ updatedAccounts: number }>('/api/accounts/batch-tags', {
      method: 'POST',
      body: { accountIds, tagIds, mode },
    }),
  exportAccounts: (body: {
    confirmPassword: string;
    format: 'lines' | 'json';
    lineFormat?: ImportFormatId;
    includeRecoveryEmail?: boolean;
    accountIds?: string[];
    tagSlug?: string;
    untagged?: boolean;
    region?: string;
    status?: AccountStatus;
    q?: string;
  }) =>
    apiRequest<{ format: 'lines' | 'json'; filename: string; count: number; content: string }>(
      '/api/accounts/export',
      { method: 'POST', body },
    ),
};

export const backupsApi = {
  list: () => apiRequest<BackupLogDTO[]>('/api/backups'),
  trigger: () => apiRequest<BackupLogDTO>('/api/backups/trigger', { method: 'POST' }),
  restore: (body: {
    confirmPassword: string;
    backupId?: string;
    envelope?: BackupEnvelopeDTO;
  }) =>
    apiRequest<{
      preRestoreBackupId: string;
      restoredAccounts: number;
      restoredTags: number;
      restoredHistory: number;
    }>('/api/backups/restore', { method: 'POST', body }),
  downloadUrl: (id: string) => `/api/backups/${id}/download`,
};

export const auditApi = {
  list: (page = 1, pageSize = 30, eventType?: string) =>
    apiRequest<AuditLogDTO[]>('/api/audit-logs', {
      query: { page, pageSize, eventType },
    }),
};
