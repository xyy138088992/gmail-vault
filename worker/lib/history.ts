import type { AccountHistorySnapshotDTO, AccountStatus, HistoryAction } from '../../shared/types';
import type { Env } from '../types';
import { CURRENT_KEY_VERSION, decryptField, encryptField } from './crypto';

export function accountAad(accountId: string, field: 'password' | 'totp'): string {
  return `account:${accountId}:${field}`;
}

export function historyAad(historyId: string): string {
  return `history:${historyId}`;
}

export interface StoredAccountRow {
  id: string;
  email: string;
  password_enc: string;
  totp_secret_enc: string;
  region: string;
  recovery_email: string;
  status: string;
  note: string;
  key_version: number;
  version: number;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

export async function buildHistoryInsertStatement(
  env: Env,
  params: {
    accountId: string;
    action: HistoryAction;
    changedFields: string[];
    snapshot: AccountHistorySnapshotDTO;
    createdAt?: number;
  },
): Promise<D1PreparedStatement> {
  const historyId = crypto.randomUUID();
  const snapshotEnc = await encryptField(
    JSON.stringify(params.snapshot),
    historyAad(historyId),
    env.MASTER_ENCRYPTION_KEY,
  );
  return env.DB.prepare(
    `INSERT INTO account_history (id, account_id, action, changed_fields, snapshot_enc, key_version, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    historyId,
    params.accountId,
    params.action,
    JSON.stringify(params.changedFields),
    snapshotEnc,
    CURRENT_KEY_VERSION,
    params.createdAt ?? Date.now(),
  );
}

export async function decryptRowToSnapshot(
  env: Env,
  row: StoredAccountRow,
): Promise<AccountHistorySnapshotDTO> {
  const [password, totpSecret] = await Promise.all([
    decryptField(row.password_enc, accountAad(row.id, 'password'), env.MASTER_ENCRYPTION_KEY),
    row.totp_secret_enc
      ? decryptField(row.totp_secret_enc, accountAad(row.id, 'totp'), env.MASTER_ENCRYPTION_KEY)
      : Promise.resolve(''),
  ]);
  return {
    email: row.email,
    password,
    totpSecret,
    region: row.region,
    recoveryEmail: row.recovery_email,
    status: row.status as AccountStatus,
    note: row.note,
  };
}

export async function decryptHistorySnapshot(
  env: Env,
  historyId: string,
  snapshotEnc: string,
): Promise<AccountHistorySnapshotDTO> {
  const plain = await decryptField(snapshotEnc, historyAad(historyId), env.MASTER_ENCRYPTION_KEY);
  return JSON.parse(plain) as AccountHistorySnapshotDTO;
}
