<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  AlertTriangle,
  Clock,
  CloudUpload,
  DatabaseBackup,
  Download,
  FileUp,
  Loader2,
  RotateCcw,
  ShieldCheck,
} from 'lucide-vue-next';
import { backupEnvelopeSchema } from '@shared/schemas';
import type { AuditLogDTO, BackupEnvelopeDTO, BackupLogDTO, PaginationMeta } from '@shared/types';
import { auditApi, backupsApi } from '@/api/endpoints';
import PasswordConfirmModal from '@/components/PasswordConfirmModal.vue';
import { useToast } from '@/composables/useToast';
import { useTagsStore } from '@/stores/tags';
import {
  AUDIT_EVENT_LABELS,
  BACKUP_TYPE_META,
  formatBytes,
  formatDateTime,
  formatRelativeTime,
} from '@/utils/format';

const toast = useToast();
const tagsStore = useTagsStore();

const tab = ref<'backups' | 'audit'>('backups');
const backups = ref<BackupLogDTO[]>([]);
const loadingBackups = ref(false);
const triggering = ref(false);

const audits = ref<AuditLogDTO[]>([]);
const auditMeta = ref<PaginationMeta>({ page: 1, pageSize: 30, total: 0, totalPages: 1 });
const loadingAudits = ref(false);

const fileInputRef = ref<HTMLInputElement | null>(null);
const restoreModalOpen = ref(false);
const restoreBackupTarget = ref<BackupLogDTO | null>(null);
const restoreUploadedEnvelope = ref<BackupEnvelopeDTO | null>(null);
const restoreFilename = ref('');
const restoring = ref(false);
const restoreError = ref('');

const latestSuccess = computed(() => backups.value.find((b) => b.status === 'success') ?? null);

async function loadBackups(): Promise<void> {
  loadingBackups.value = true;
  try {
    const res = await backupsApi.list();
    backups.value = res.data;
  } catch (err) {
    toast.error('加载备份记录失败', err instanceof Error ? err.message : undefined);
  } finally {
    loadingBackups.value = false;
  }
}

async function loadAudits(page = 1): Promise<void> {
  loadingAudits.value = true;
  try {
    const res = await auditApi.list(page, 30);
    audits.value = res.data;
    if (res.meta) auditMeta.value = res.meta;
  } catch (err) {
    toast.error('加载审计日志失败', err instanceof Error ? err.message : undefined);
  } finally {
    loadingAudits.value = false;
  }
}

async function triggerManualBackup(): Promise<void> {
  if (triggering.value) return;
  triggering.value = true;
  try {
    const res = await backupsApi.trigger();
    toast.success(
      'R2 加密备份完成',
      `已归档 ${res.data.accountCount} 条账号 · ${formatBytes(res.data.fileSize)}`,
    );
    await loadBackups();
  } catch (err) {
    toast.error('备份失败', err instanceof Error ? err.message : undefined);
  } finally {
    triggering.value = false;
  }
}

function openCloudRestore(item: BackupLogDTO): void {
  restoreBackupTarget.value = item;
  restoreUploadedEnvelope.value = null;
  restoreFilename.value = item.r2Key.split('/').pop() || item.r2Key;
  restoreError.value = '';
  restoreModalOpen.value = true;
}

async function onUploadBackupFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  try {
    const text = await file.text();
    const parsed = backupEnvelopeSchema.parse(JSON.parse(text));
    restoreBackupTarget.value = null;
    restoreUploadedEnvelope.value = parsed;
    restoreFilename.value = file.name;
    restoreError.value = '';
    restoreModalOpen.value = true;
  } catch {
    toast.error('备份文件无效', '请选择合法的 .enc.json 加密备份信封文件');
  }
}

async function executeRestore(password: string): Promise<void> {
  restoring.value = true;
  restoreError.value = '';
  try {
    const res = await backupsApi.restore({
      confirmPassword: password,
      backupId: restoreBackupTarget.value?.id,
      envelope: restoreUploadedEnvelope.value ?? undefined,
    });
    restoreModalOpen.value = false;
    toast.success(
      `恢复成功：${res.data.restoredAccounts} 条账号 / ${res.data.restoredTags} 个标签`,
      '已自动在 R2 生成恢复前保护快照 (pre_restore)',
    );
    await Promise.all([loadBackups(), tagsStore.refresh()]);
  } catch (err) {
    restoreError.value = err instanceof Error ? err.message : '恢复失败';
  } finally {
    restoring.value = false;
  }
}

function switchTab(next: 'backups' | 'audit'): void {
  tab.value = next;
  if (next === 'audit' && audits.value.length === 0) {
    void loadAudits(1);
  }
}

onMounted(() => {
  void loadBackups();
});
</script>

<template>
  <div class="space-y-3">
    <section class="glass-panel rounded-xl px-3.5 py-3 sm:px-4">
      <div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-center gap-2.5">
          <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300">
            <DatabaseBackup class="h-4 w-4" />
          </div>
          <div class="min-w-0">
            <h2 class="text-base font-semibold text-white">备份与审计日志</h2>
            <p class="truncate text-[11px] text-zinc-400">
              每日 UTC 02:00 自动备份到 R2（保留 7 日 / 4 周 / 6 月）
            </p>
          </div>
        </div>
        <div class="flex gap-1.5 sm:gap-2">
          <input
            ref="fileInputRef"
            type="file"
            accept=".json,.enc.json"
            class="hidden"
            @change="onUploadBackupFile"
          />
          <button type="button" class="btn-ghost flex-1 px-2.5 py-1.5 text-xs sm:flex-initial" @click="fileInputRef?.click()">
            <FileUp class="h-3.5 w-3.5" /> 本地恢复
          </button>
          <button
            type="button"
            class="btn-primary flex-1 px-2.5 py-1.5 text-xs sm:flex-initial"
            :disabled="triggering"
            @click="triggerManualBackup"
          >
            <Loader2 v-if="triggering" class="h-3.5 w-3.5 animate-spin" />
            <CloudUpload v-else class="h-3.5 w-3.5" />
            <span>立即备份</span>
          </button>
        </div>
      </div>

      <div class="mt-2.5 grid gap-2 border-t border-white/[0.06] pt-2.5 sm:grid-cols-3">
        <div class="rounded-lg border border-white/[0.07] bg-black/25 px-3 py-2">
          <p class="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <Clock class="h-3 w-3 text-cyan-400" /> 最近成功备份
          </p>
          <p class="mt-0.5 text-xs font-semibold text-white">
            {{ latestSuccess ? formatRelativeTime(latestSuccess.createdAt) : '暂无备份' }}
            <span v-if="latestSuccess" class="ml-1 font-mono font-normal text-[10px] text-zinc-500">
              {{ formatDateTime(latestSuccess.createdAt).slice(5, 16) }}
            </span>
          </p>
        </div>
        <div class="rounded-lg border border-white/[0.07] bg-black/25 px-3 py-2">
          <p class="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <ShieldCheck class="h-3 w-3 text-emerald-400" /> 自动调度
          </p>
          <p class="mt-0.5 font-mono text-xs font-semibold text-emerald-300">
            0 2 * * * UTC <span class="font-sans font-normal text-[10px] text-zinc-500">(10:00 北京)</span>
          </p>
        </div>
        <div class="rounded-lg border border-amber-500/25 bg-amber-500/[0.07] px-3 py-2">
          <p class="flex items-center gap-1.5 text-[11px] text-amber-300">
            <AlertTriangle class="h-3 w-3" /> 主密钥提醒
          </p>
          <p class="mt-0.5 text-[11px] text-amber-100/85">
            离线保存 <code class="rounded bg-black/30 px-1">MASTER_ENCRYPTION_KEY</code>，勿存 R2
          </p>
        </div>
      </div>
    </section>

    <div class="flex gap-1.5">
      <button
        type="button"
        :class="tab === 'backups' ? 'border-zinc-400/50 bg-white/[0.08] text-white' : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'"
        class="rounded-lg border px-3 py-1.5 text-xs font-medium transition"
        @click="switchTab('backups')"
      >
        R2 快照 ({{ backups.length }})
      </button>
      <button
        type="button"
        :class="tab === 'audit' ? 'border-zinc-400/50 bg-white/[0.08] text-white' : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'"
        class="rounded-lg border px-3 py-1.5 text-xs font-medium transition"
        @click="switchTab('audit')"
      >
        审计日志
      </button>
    </div>

    <div v-if="tab === 'backups'" class="glass-panel overflow-hidden rounded-xl">
      <div v-if="loadingBackups" class="py-12 text-center text-xs text-zinc-400">
        <Loader2 class="mx-auto mb-2 h-5 w-5 animate-spin text-zinc-400" />
        加载备份记录...
      </div>
      <div v-else-if="backups.length === 0" class="py-12 text-center">
        <p class="text-sm font-medium text-zinc-300">暂无 R2 备份快照</p>
        <p class="mt-1 text-xs text-zinc-500">点击「立即备份」生成首个快照</p>
      </div>
      <div v-else>
        <div class="hidden overflow-x-auto md:block">
          <table class="w-full min-w-[780px] text-left text-xs">
            <thead>
              <tr class="border-b border-white/[0.07] bg-white/[0.025] text-[11px] text-zinc-400">
                <th class="px-4 py-2">类型</th>
                <th class="px-3 py-2">R2 对象键</th>
                <th class="px-3 py-2">数据规模</th>
                <th class="px-3 py-2">大小</th>
                <th class="px-3 py-2">SHA-256</th>
                <th class="px-3 py-2">时间</th>
                <th class="px-4 py-2 text-right">操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/[0.05]">
              <tr v-for="item in backups" :key="item.id" class="hover:bg-white/[0.025]">
                <td class="px-4 py-2 whitespace-nowrap">
                  <span
                    :class="BACKUP_TYPE_META[item.backupType]?.badge"
                    class="inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium"
                  >
                    {{ BACKUP_TYPE_META[item.backupType]?.label || item.backupType }}
                  </span>
                </td>
                <td class="max-w-[230px] truncate px-3 py-2 font-mono text-zinc-200" :title="item.r2Key">
                  {{ item.r2Key }}
                </td>
                <td class="px-3 py-2 text-zinc-300 whitespace-nowrap">
                  <span v-if="item.status === 'success'">
                    {{ item.accountCount }} 账号 · {{ item.tagCount }} 标签
                  </span>
                  <span v-else class="text-rose-400">失败：{{ item.errorMessage }}</span>
                </td>
                <td class="px-3 py-2 font-mono text-zinc-400 whitespace-nowrap">{{ formatBytes(item.fileSize) }}</td>
                <td class="px-3 py-2 font-mono text-zinc-500" :title="item.checksumSha256">
                  {{ item.checksumSha256 ? `${item.checksumSha256.slice(0, 10)}…` : '—' }}
                </td>
                <td class="px-3 py-2 font-mono text-zinc-400 whitespace-nowrap">
                  {{ formatDateTime(item.createdAt) }}
                </td>
                <td class="px-4 py-2 text-right whitespace-nowrap">
                  <div v-if="item.status === 'success'" class="inline-flex gap-1.5">
                    <a :href="backupsApi.downloadUrl(item.id)" class="btn-ghost px-2 py-1 text-xs">
                      <Download class="h-3 w-3" /> 下载
                    </a>
                    <button type="button" class="btn-danger px-2 py-1 text-xs" @click="openCloudRestore(item)">
                      <RotateCcw class="h-3 w-3" /> 恢复
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="divide-y divide-white/[0.06] md:hidden">
          <div v-for="item in backups" :key="item.id" class="space-y-1.5 px-3 py-2.5 text-xs">
            <div class="flex items-center justify-between gap-2">
              <span
                :class="BACKUP_TYPE_META[item.backupType]?.badge"
                class="inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium"
              >
                {{ BACKUP_TYPE_META[item.backupType]?.label || item.backupType }}
              </span>
              <span class="font-mono text-[11px] text-zinc-500">{{ formatDateTime(item.createdAt).slice(5) }}</span>
            </div>
            <div class="flex items-center justify-between gap-2 text-[11px]">
              <span class="text-zinc-300">
                <template v-if="item.status === 'success'">
                  {{ item.accountCount }} 账号 · {{ item.tagCount }} 标签 · {{ formatBytes(item.fileSize) }}
                </template>
                <span v-else class="text-rose-400">失败：{{ item.errorMessage }}</span>
              </span>
              <div v-if="item.status === 'success'" class="flex shrink-0 gap-1.5">
                <a :href="backupsApi.downloadUrl(item.id)" class="btn-ghost px-2 py-1 text-[11px]">下载</a>
                <button type="button" class="btn-danger px-2 py-1 text-[11px]" @click="openCloudRestore(item)">恢复</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="glass-panel overflow-hidden rounded-xl">
      <div v-if="loadingAudits" class="py-12 text-center text-xs text-zinc-400">
        <Loader2 class="mx-auto mb-2 h-5 w-5 animate-spin text-zinc-400" />
        加载审计日志...
      </div>
      <div v-else>
        <div class="hidden overflow-x-auto md:block">
          <table class="w-full min-w-[700px] text-left text-xs">
            <thead>
              <tr class="border-b border-white/[0.07] bg-white/[0.025] text-[11px] text-zinc-400">
                <th class="px-4 py-2">事件</th>
                <th class="px-3 py-2">详情</th>
                <th class="px-3 py-2">来源 IP</th>
                <th class="px-4 py-2 text-right">时间</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/[0.05]">
              <tr v-for="log in audits" :key="log.id" class="hover:bg-white/[0.025]">
                <td class="px-4 py-2 whitespace-nowrap">
                  <span
                    :class="AUDIT_EVENT_LABELS[log.eventType]?.tone || 'text-zinc-300 border-white/10 bg-white/5'"
                    class="inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium"
                  >
                    {{ AUDIT_EVENT_LABELS[log.eventType]?.label || log.eventType }}
                  </span>
                </td>
                <td class="max-w-[340px] truncate px-3 py-2 font-mono text-zinc-400" :title="log.detail">
                  {{ log.detail || log.targetId || '—' }}
                </td>
                <td class="px-3 py-2 font-mono text-zinc-400 whitespace-nowrap">{{ log.ip || 'system' }}</td>
                <td class="px-4 py-2 text-right font-mono text-zinc-500 whitespace-nowrap">
                  {{ formatDateTime(log.createdAt) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="divide-y divide-white/[0.06] md:hidden">
          <div v-for="log in audits" :key="log.id" class="space-y-1 px-3 py-2 text-xs">
            <div class="flex items-center justify-between gap-2">
              <span
                :class="AUDIT_EVENT_LABELS[log.eventType]?.tone || 'text-zinc-300 border-white/10 bg-white/5'"
                class="inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium"
              >
                {{ AUDIT_EVENT_LABELS[log.eventType]?.label || log.eventType }}
              </span>
              <span class="font-mono text-[10px] text-zinc-500">{{ formatDateTime(log.createdAt).slice(5) }}</span>
            </div>
            <p class="truncate font-mono text-[11px] text-zinc-400">
              {{ log.detail || log.targetId || '—' }} · {{ log.ip || 'system' }}
            </p>
          </div>
        </div>
      </div>
      <div
        v-if="auditMeta.totalPages > 1"
        class="flex items-center justify-between border-t border-white/[0.06] px-5 py-3 text-xs text-zinc-400"
      >
        <span>第 {{ auditMeta.page }} / {{ auditMeta.totalPages }} 页</span>
        <div class="flex gap-2">
          <button
            type="button"
            class="btn-ghost px-2.5 py-1 text-xs"
            :disabled="auditMeta.page <= 1"
            @click="loadAudits(auditMeta.page - 1)"
          >
            上一页
          </button>
          <button
            type="button"
            class="btn-ghost px-2.5 py-1 text-xs"
            :disabled="auditMeta.page >= auditMeta.totalPages"
            @click="loadAudits(auditMeta.page + 1)"
          >
            下一页
          </button>
        </div>
      </div>
    </div>

    <PasswordConfirmModal
      :open="restoreModalOpen"
      title="从加密快照恢复数据库"
      :description="`即将使用「${restoreFilename}」覆盖当前账号、标签与历史表。系统会先校验 SHA-256 并自动在 R2 生成一份 pre_restore 保护快照，确认继续？`"
      confirm-label="确认校验并恢复"
      :loading="restoring"
      :error-message="restoreError"
      @close="restoreModalOpen = false"
      @confirm="executeRestore"
    />
  </div>
</template>
