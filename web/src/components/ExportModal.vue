<script setup lang="ts">
import { ref, watch } from 'vue';
import { Copy, Download, Loader2, ShieldAlert, X } from 'lucide-vue-next';
import { EXPORT_FORMAT_PRESETS } from '@shared/parser';
import type { AccountStatus, ImportFormatId } from '@shared/types';
import { accountsApi } from '@/api/endpoints';
import { useClipboard } from '@/composables/useClipboard';
import { useToast } from '@/composables/useToast';
import { triggerTextDownload } from '@/utils/format';

const props = defineProps<{
  open: boolean;
  scopeLabel: string;
  selectedIds: string[];
  tagSlug?: string;
  untagged?: boolean;
  region?: string;
  status?: AccountStatus | '';
  q?: string;
}>();

const emit = defineEmits<{ close: [] }>();

const toast = useToast();
const { copy } = useClipboard();

const format = ref<'lines' | 'json'>('lines');
const lineFormat = ref<ImportFormatId>('email_pass_2fa_region');
const confirmPassword = ref('');
const loading = ref(false);
const errorMsg = ref('');
const exported = ref<{ filename: string; count: number; content: string } | null>(null);

watch(
  () => props.open,
  (val) => {
    if (val) {
      confirmPassword.value = '';
      errorMsg.value = '';
      exported.value = null;
    }
  },
);

async function runExport(): Promise<void> {
  if (!confirmPassword.value || loading.value) return;
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await accountsApi.exportAccounts({
      confirmPassword: confirmPassword.value,
      format: format.value,
      lineFormat: format.value === 'lines' ? lineFormat.value : undefined,
      accountIds: props.selectedIds.length ? props.selectedIds : undefined,
      tagSlug: props.selectedIds.length ? undefined : props.tagSlug,
      untagged: props.selectedIds.length ? undefined : props.untagged,
      region: props.selectedIds.length ? undefined : props.region || undefined,
      status: props.selectedIds.length ? undefined : props.status || undefined,
      q: props.selectedIds.length ? undefined : props.q || undefined,
    });
    exported.value = {
      filename: res.data.filename,
      count: res.data.count,
      content: res.data.content,
    };
    confirmPassword.value = '';
    toast.success(`已导出 ${res.data.count} 条账号`, '请妥善保管明文文件');
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '导出失败';
  } finally {
    loading.value = false;
  }
}

function downloadFile(): void {
  if (!exported.value) return;
  const mime =
    format.value === 'json' ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8';
  triggerTextDownload(exported.value.filename, exported.value.content, mime);
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="open"
        class="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        @click.self="emit('close')"
      >
        <div class="modal-card glass-panel-strong w-full max-w-lg rounded-2xl p-6">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3">
              <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-300">
                <ShieldAlert class="h-5 w-5" />
              </div>
              <div>
                <h3 class="text-base font-semibold text-white">导出账号数据</h3>
                <p class="text-xs text-zinc-400">
                  范围：{{ selectedIds.length ? `已勾选 ${selectedIds.length} 条账号` : scopeLabel }}
                </p>
              </div>
            </div>
            <button
              type="button"
              class="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
              @click="emit('close')"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <form v-if="!exported" class="mt-5 space-y-4" @submit.prevent="runExport">
            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                :class="
                  format === 'lines'
                    ? 'border-indigo-500/70 bg-indigo-500/15 text-white'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
                "
                class="rounded-xl border p-3 text-left transition"
                @click="format = 'lines'"
              >
                <p class="text-sm font-medium">标准文本 (.txt)</p>
                <p class="mt-0.5 font-mono text-[11px] opacity-75">账号----密码----2FA----地区</p>
              </button>
              <button
                type="button"
                :class="
                  format === 'json'
                    ? 'border-indigo-500/70 bg-indigo-500/15 text-white'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
                "
                class="rounded-xl border p-3 text-left transition"
                @click="format = 'json'"
              >
                <p class="text-sm font-medium">结构化 (.json)</p>
                <p class="mt-0.5 text-[11px] opacity-75">含备注、状态与标签名</p>
              </button>
            </div>

            <div v-if="format === 'lines'">
              <label class="mb-1.5 block text-xs font-medium text-zinc-300">文本导出格式</label>
              <select v-model="lineFormat" class="vault-input py-2 text-xs">
                <option v-for="p in EXPORT_FORMAT_PRESETS" :key="p.id" :value="p.id">
                  {{ p.label }}
                </option>
              </select>
            </div>

            <div>
              <label class="mb-1.5 block text-xs font-medium text-zinc-300">
                管理员二次验证密码 *
              </label>
              <input
                v-model="confirmPassword"
                type="password"
                autocomplete="current-password"
                placeholder="导出含明文密码与 2FA，请输入管理员密码"
                class="vault-input"
              />
              <p v-if="errorMsg" class="mt-1.5 text-xs text-rose-400">{{ errorMsg }}</p>
            </div>

            <div class="flex justify-end gap-2 pt-1">
              <button type="button" class="btn-ghost" @click="emit('close')">取消</button>
              <button type="submit" class="btn-primary" :disabled="!confirmPassword || loading">
                <Loader2 v-if="loading" class="h-4 w-4 animate-spin" />
                <span>验证并生成导出</span>
              </button>
            </div>
          </form>

          <div v-else class="mt-5 space-y-4">
            <div class="flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              <span>已就绪：{{ exported.count }} 条账号（{{ exported.filename }}）</span>
              <span class="text-amber-300">注意明文安全</span>
            </div>
            <textarea
              :value="exported.content"
              readonly
              rows="8"
              class="vault-input font-mono text-xs leading-relaxed"
            />
            <div class="flex justify-end gap-2">
              <button type="button" class="btn-ghost" @click="emit('close')">关闭</button>
              <button
                type="button"
                class="btn-ghost"
                @click="copy(exported.content, '导出内容', true)"
              >
                <Copy class="h-4 w-4" />
                <span>复制全部</span>
              </button>
              <button type="button" class="btn-primary" @click="downloadFile">
                <Download class="h-4 w-4" />
                <span>下载文件</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
