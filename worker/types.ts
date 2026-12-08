export interface Env {
  DB: D1Database;
  BACKUP_BUCKET: R2Bucket;
  ASSETS: Fetcher;
  APP_ENV?: string;
  MASTER_ENCRYPTION_KEY: string;
  SESSION_SECRET: string;
  ADMIN_USERNAME?: string;
  ADMIN_PASSWORD_HASH?: string;
}

export interface AuthAdmin {
  id: string;
  username: string;
  sessionId: string;
}

export interface AppVariables {
  admin: AuthAdmin;
  clientIp: string;
  userAgent: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
