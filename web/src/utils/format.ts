import type { AccountStatus, BackupType, HistoryAction } from '@shared/types';

export function formatDateTime(ts: number | null | undefined): string {
  if (!ts) return '—';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function formatRelativeTime(ts: number | null | undefined): string {
  if (!ts) return '从未';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec < 2592000) return `${Math.floor(diffSec / 86400)} 天前`;
  return formatDateTime(ts).slice(0, 10);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const STATUS_META: Record<
  AccountStatus,
  { label: string; dot: string; badge: string }
> = {
  active: {
    label: '正常',
    dot: 'bg-emerald-400',
    badge: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300',
  },
  pending: {
    label: '待验证',
    dot: 'bg-sky-400',
    badge: 'border-sky-500/30 bg-sky-500/12 text-sky-300',
  },
  restricted: {
    label: '受限',
    dot: 'bg-amber-400',
    badge: 'border-amber-500/30 bg-amber-500/12 text-amber-300',
  },
  suspended: {
    label: '停用',
    dot: 'bg-rose-400',
    badge: 'border-rose-500/30 bg-rose-500/12 text-rose-300',
  },
};

export const BACKUP_TYPE_META: Record<BackupType, { label: string; badge: string }> = {
  daily: {
    label: '定时日备',
    badge: 'border-cyan-500/30 bg-cyan-500/12 text-cyan-300',
  },
  manual: {
    label: '手动备份',
    badge: 'border-indigo-500/30 bg-indigo-500/12 text-indigo-300',
  },
  pre_restore: {
    label: '恢复前保护',
    badge: 'border-amber-500/30 bg-amber-500/12 text-amber-300',
  },
};

export const HISTORY_ACTION_LABELS: Record<HistoryAction, string> = {
  create: '创建账号',
  update: '编辑更新',
  soft_delete: '移入回收站',
  restore: '从回收站恢复',
  import_overwrite: '批量导入更新',
};

export const FIELD_LABELS: Record<string, string> = {
  email: '邮箱',
  password: '密码',
  totpSecret: '2FA 密钥',
  region: '地区',
  recoveryEmail: '辅助邮箱',
  status: '状态',
  note: '备注',
  tags: '标签',
  deletedAt: '回收站状态',
  fill_empty: '补全空字段',
};

export const AUDIT_EVENT_LABELS: Record<string, { label: string; tone: string }> = {
  'auth.login_success': { label: '管理员登录', tone: 'text-emerald-300 border-emerald-500/25 bg-emerald-500/10' },
  'auth.login_failed': { label: '登录失败', tone: 'text-rose-300 border-rose-500/25 bg-rose-500/10' },
  'auth.login_locked': { label: '登录触发锁定', tone: 'text-rose-200 border-rose-500/40 bg-rose-500/20' },
  'auth.logout': { label: '退出登录', tone: 'text-zinc-300 border-white/10 bg-white/5' },
  'auth.change_password': { label: '修改管理员密码', tone: 'text-amber-300 border-amber-500/30 bg-amber-500/12' },
  'account.create': { label: '新增账号', tone: 'text-indigo-300 border-indigo-500/25 bg-indigo-500/10' },
  'account.update': { label: '编辑账号', tone: 'text-sky-300 border-sky-500/25 bg-sky-500/10' },
  'account.soft_delete': { label: '移入回收站', tone: 'text-amber-300 border-amber-500/25 bg-amber-500/10' },
  'account.restore': { label: '恢复账号', tone: 'text-emerald-300 border-emerald-500/25 bg-emerald-500/10' },
  'account.permanent_delete': { label: '彻底删除账号', tone: 'text-rose-300 border-rose-500/35 bg-rose-500/15' },
  'account.reveal_secret': { label: '解密查看密钥', tone: 'text-purple-300 border-purple-500/30 bg-purple-500/12' },
  'account.reveal_history': { label: '解密历史快照', tone: 'text-purple-300 border-purple-500/30 bg-purple-500/12' },
  'account.batch_import': { label: '批量导入账号', tone: 'text-cyan-300 border-cyan-500/25 bg-cyan-500/10' },
  'account.batch_tags': { label: '批量调整标签', tone: 'text-indigo-300 border-indigo-500/25 bg-indigo-500/10' },
  'account.export': { label: '导出账号数据', tone: 'text-amber-200 border-amber-500/35 bg-amber-500/15' },
  'tag.create': { label: '创建标签', tone: 'text-indigo-300 border-indigo-500/25 bg-indigo-500/10' },
  'tag.update': { label: '编辑标签', tone: 'text-sky-300 border-sky-500/25 bg-sky-500/10' },
  'tag.delete': { label: '删除标签', tone: 'text-amber-300 border-amber-500/25 bg-amber-500/10' },
  'backup.manual': { label: '手动 R2 备份', tone: 'text-cyan-300 border-cyan-500/30 bg-cyan-500/12' },
  'backup.cron_daily': { label: '定时 R2 备份', tone: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/12' },
  'backup.download': { label: '下载加密备份', tone: 'text-amber-300 border-amber-500/30 bg-amber-500/12' },
  'backup.restore': { label: '恢复数据库备份', tone: 'text-rose-200 border-rose-500/40 bg-rose-500/20' },
};

export function generateStrongPassword(length = 18): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
  const buf = new Uint32Array(length);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => charset[n % charset.length]).join('');
}

export function triggerTextDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
