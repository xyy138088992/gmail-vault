<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Loader2,
  ScanSearch,
  Upload,
  X,
  XCircle,
} from 'lucide-vue-next';
import {
  getImportFormatPreset,
  IMPORT_DELIMITERS,
  IMPORT_FORMAT_PRESETS,
} from '@shared/parser';
import type {
  AccountStatus,
  ImportDelimiterId,
  ImportFormatId,
  ImportPreviewResultDTO,
  ImportStrategy,
} from '@shared/types';
import { accountsApi } from '@/api/endpoints';
import { useToast } from '@/composables/useToast';
import { useTagsStore } from '@/stores/tags';
import TagBadge from './TagBadge.vue';

const props = defineProps<{
  open: boolean;
  defaultTagIds?: string[];
}>();

const emit = defineEmits<{
  close: [];
  imported: [];
}>();

const tagsStore = useTagsStore();
const toast = useToast();

const rawText = ref('');
const formatPreset = ref<ImportFormatId>('auto');
const delimiter = ref<ImportDelimiterId>('auto');
const strategy = ref<ImportStrategy>('skip');
const defaultStatus = ref<AccountStatus>('active');
const selectedTagIds = ref<string[]>([]);
const preview = ref<ImportPreviewResultDTO | null>(null);
const previewing = ref(false);
const committing = ref(false);
const dragActive = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);

const featuredPresets = IMPORT_FORMAT_PRESETS.filter((p) => p.featured);
const activePreset = computed(() => getImportFormatPreset(formatPreset.value));

watch(
  () => props.open,
  (val) => {
    if (val) {
      rawText.value = '';
      preview.value = null;
      formatPreset.value = 'auto';
      delimiter.value = 'auto';
      strategy.value = 'skip';
      defaultStatus.value = 'active';
      selectedTagIds.value = [...(props.defaultTagIds ?? [])];
    }
  },
);

function formatShortLabel(id?: ImportFormatId): string {
  return id ? getImportFormatPreset(id).shortLabel : '—';
}

const lineEstimate = computed(() =>
  rawText.value
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#')).length,
);

const actionableCount = computed(() => {
  if (!preview.value) return 0;
  return strategy.value === 'skip'
    ? preview.value.validCount
    : preview.value.validCount + preview.value.duplicateInDbCount;
});

function toggleTag(id: string): void {
  if (selectedTagIds.value.includes(id)) {
    selectedTagIds.value = selectedTagIds.value.filter((t) => t !== id);
  } else {
    selectedTagIds.value = [...selectedTagIds.value, id];
  }
}

async function readFile(file: File): Promise<void> {
  if (file.size > 2_000_000) {
    toast.error('文件过大', '单次导入文件请小于 2MB');
    return;
  }
  const text = await file.text();
  rawText.value = rawText.value.trim() ? `${rawText.value.trim()}\n${text}` : text;
  preview.value = null;
  toast.info(`已载入文件 ${file.name}`);
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) void readFile(file);
  input.value = '';
}

function onDrop(event: DragEvent): void {
  dragActive.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (file) void readFile(file);
}

async function runPreview(): Promise<void> {
  if (!rawText.value.trim() || previewing.value) return;
  previewing.value = true;
  try {
    const res = await accountsApi.importPreview(
      rawText.value,
      formatPreset.value,
      delimiter.value,
    );
    preview.value = res.data;
  } catch (err) {
    toast.error('预检失败', err instanceof Error ? err.message : undefined);
  } finally {
    previewing.value = false;
  }
}

async function commitImport(): Promise<void> {
  if (!rawText.value.trim() || committing.value) return;
  committing.value = true;
  try {
    const res = await accountsApi.importCommit({
      rawText: rawText.value,
      formatPreset: formatPreset.value,
      delimiter: delimiter.value,
      strategy: strategy.value,
      tagIds: selectedTagIds.value,
      defaultStatus: defaultStatus.value,
    });
    const r = res.data;
    toast.success(
      `导入完成：新增 ${r.created} / 更新 ${r.updated}`,
      `跳过 ${r.skipped} 条 · 异常 ${r.failed} 条`,
    );
    emit('imported');
  } catch (err) {
    toast.error('导入失败', err instanceof Error ? err.message : undefined);
  } finally {
    committing.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="open"
        class="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        @click.self="emit('close')"
      >
        <div class="modal-card glass-panel-strong flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl">
          <div class="flex items-center justify-between border-b border-white/8 px-6 py-4">
            <div class="flex items-center gap-3">
              <div class="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300">
                <Upload class="h-4 w-4" />
              </div>
              <div>
                <h3 class="text-base font-semibold text-white">批量导入账号</h3>
                <p class="text-[11px] text-zinc-400">
                  支持 14 种格式预设与混排自动识别，忽略空行与 # 注释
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

          <div class="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <div class="space-y-2.5 rounded-xl border border-white/8 bg-white/[0.025] p-3.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="mr-1 text-[11px] text-zinc-400">常用预设：</span>
                <button
                  v-for="p in featuredPresets"
                  :key="p.id"
                  type="button"
                  :class="
                    formatPreset === p.id
                      ? 'border-cyan-400/60 bg-cyan-500/18 text-cyan-100'
                      : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
                  "
                  class="rounded-full border px-2.5 py-1 text-[11px] font-medium transition"
                  @click="
                    formatPreset = p.id;
                    preview = null;
                  "
                >
                  {{ p.shortLabel }}
                </button>
              </div>

              <div class="grid gap-3 sm:grid-cols-3">
                <div class="sm:col-span-2">
                  <label class="mb-1 block text-[11px] font-medium text-zinc-400">
                    全部格式预设（14 种）
                  </label>
                  <select
                    v-model="formatPreset"
                    class="vault-input py-2 text-xs"
                    @change="preview = null"
                  >
                    <option v-for="p in IMPORT_FORMAT_PRESETS" :key="p.id" :value="p.id">
                      {{ p.label }}
                    </option>
                  </select>
                </div>

                <div>
                  <label class="mb-1 block text-[11px] font-medium text-zinc-400">字段分隔符</label>
                  <select
                    v-model="delimiter"
                    class="vault-input py-2 text-xs"
                    @change="preview = null"
                  >
                    <option v-for="d in IMPORT_DELIMITERS" :key="d.id" :value="d.id">
                      {{ d.label }}
                    </option>
                  </select>
                </div>
              </div>
            </div>

            <div
              :class="dragActive ? 'border-cyan-400/70 bg-cyan-500/10' : 'border-white/10 bg-white/[0.02]'"
              class="rounded-xl border border-dashed p-3 transition"
              @dragover.prevent="dragActive = true"
              @dragleave="dragActive = false"
              @drop.prevent="onDrop"
            >
              <div class="mb-2 flex items-center justify-between">
                <span class="text-xs text-zinc-400">
                  已检测到 <strong class="text-zinc-100">{{ lineEstimate }}</strong> 条有效文本行
                </span>
                <div class="flex items-center gap-2">
                  <input
                    ref="fileInputRef"
                    type="file"
                    accept=".txt,.csv,.log"
                    class="hidden"
                    @change="onFileChange"
                  />
                  <button
                    type="button"
                    class="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-300 transition hover:bg-white/10 hover:text-white"
                    @click="fileInputRef?.click()"
                  >
                    <FileUp class="h-3.5 w-3.5" />
                    <span>选择 / 拖拽 .txt</span>
                  </button>
                </div>
              </div>
              <textarea
                v-model="rawText"
                rows="6"
                :placeholder="activePreset.example"
                class="vault-input font-mono text-xs leading-relaxed"
                @input="preview = null"
              />
            </div>

            <div>
              <label class="mb-1.5 block text-xs font-medium text-zinc-300">重复账号处理策略</label>
              <div class="grid max-w-md grid-cols-3 gap-1.5">
                <button
                  v-for="opt in [
                    { value: 'skip', label: '跳过重复' },
                    { value: 'overwrite', label: '覆盖更新' },
                    { value: 'fill_empty', label: '仅补空项' },
                  ]"
                  :key="opt.value"
                  type="button"
                  :class="
                    strategy === opt.value
                      ? 'border-indigo-500/70 bg-indigo-500/20 text-white'
                      : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
                  "
                  class="rounded-lg border px-2 py-2 text-xs font-medium transition"
                  @click="strategy = opt.value as ImportStrategy"
                >
                  {{ opt.label }}
                </button>
              </div>
            </div>

            <div v-if="tagsStore.tags.length > 0">
              <label class="mb-2 block text-xs font-medium text-zinc-300">
                导入时自动绑定标签（已选 {{ selectedTagIds.length }} 个）
              </label>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="tag in tagsStore.tags"
                  :key="tag.id"
                  type="button"
                  :class="selectedTagIds.includes(tag.id) ? 'opacity-100 scale-[1.02]' : 'opacity-40 hover:opacity-75'"
                  class="transition"
                  @click="toggleTag(tag.id)"
                >
                  <TagBadge :tag="tag" clickable />
                </button>
              </div>
            </div>

            <div v-if="preview" class="space-y-3 rounded-xl border border-white/10 bg-zinc-950/60 p-4">
              <div class="flex flex-wrap gap-2 text-xs">
                <span class="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-1 text-emerald-300">
                  <CheckCircle2 class="h-3.5 w-3.5" /> 合法新增 {{ preview.validCount }}
                </span>
                <span class="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/12 px-2.5 py-1 text-amber-300">
                  <AlertTriangle class="h-3.5 w-3.5" /> 库内重复 {{ preview.duplicateInDbCount }}
                </span>
                <span class="inline-flex items-center gap-1 rounded-full border border-zinc-500/30 bg-zinc-500/12 px-2.5 py-1 text-zinc-300">
                  文本内重复 {{ preview.duplicateInInputCount }}
                </span>
                <span class="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/12 px-2.5 py-1 text-rose-300">
                  <XCircle class="h-3.5 w-3.5" /> 格式异常 {{ preview.errorCount }}
                </span>
              </div>

              <div class="max-h-52 overflow-y-auto rounded-lg border border-white/8">
                <table class="w-full text-left text-xs">
                  <thead class="sticky top-0 bg-zinc-900/95 text-zinc-400">
                    <tr>
                      <th class="px-2.5 py-2 font-medium">行</th>
                      <th class="px-2.5 py-2 font-medium">邮箱</th>
                      <th class="px-2.5 py-2 font-medium">辅助邮箱</th>
                      <th class="px-2.5 py-2 font-medium">2FA</th>
                      <th class="px-2.5 py-2 font-medium">地区</th>
                      <th class="px-2.5 py-2 font-medium">识别格式</th>
                      <th class="px-2.5 py-2 font-medium">状态 / 提示</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-white/5">
                    <tr v-for="line in preview.lines" :key="`${line.lineNumber}-${line.email}`">
                      <td class="px-2.5 py-1.5 font-mono text-zinc-500">#{{ line.lineNumber }}</td>
                      <td class="max-w-[170px] truncate px-2.5 py-1.5 font-mono text-zinc-200" :title="line.email">
                        {{ line.email || '—' }}
                      </td>
                      <td class="max-w-[150px] truncate px-2.5 py-1.5 font-mono text-zinc-400" :title="line.recoveryEmail">
                        {{ line.recoveryEmail || '—' }}
                      </td>
                      <td class="px-2.5 py-1.5 text-zinc-400">{{ line.hasTotp ? '已配' : '无' }}</td>
                      <td class="px-2.5 py-1.5 font-mono text-zinc-300">{{ line.region || '—' }}</td>
                      <td class="px-2.5 py-1.5 whitespace-nowrap">
                        <span
                          v-if="line.detectedFormat"
                          class="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-300"
                        >
                          {{ formatShortLabel(line.detectedFormat) }}
                        </span>
                        <span v-else class="text-zinc-600">—</span>
                      </td>
                      <td class="px-2.5 py-1.5">
                        <span v-if="line.status === 'valid'" class="text-emerald-400">
                          可新增{{ line.warnings.length ? `（${line.warnings.join('、')}）` : '' }}
                        </span>
                        <span v-else-if="line.status === 'duplicate_in_db'" class="text-amber-300">
                          库内已存在{{ line.warnings.length ? `（${line.warnings.join('、')}）` : '' }}
                        </span>
                        <span v-else-if="line.status === 'duplicate_in_input'" class="text-zinc-400">
                          文本重复（将跳过）
                        </span>
                        <span v-else class="text-rose-400">{{ line.errorMessage }}</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div class="flex items-center justify-between border-t border-white/8 bg-white/[0.02] px-6 py-4">
            <button
              type="button"
              class="btn-ghost"
              :disabled="!rawText.trim() || previewing || committing"
              @click="runPreview"
            >
              <Loader2 v-if="previewing" class="h-4 w-4 animate-spin" />
              <ScanSearch v-else class="h-4 w-4" />
              <span>{{ preview ? '重新预检' : '先执行预检' }}</span>
            </button>
            <div class="flex gap-2">
              <button type="button" class="btn-ghost" :disabled="committing" @click="emit('close')">
                取消
              </button>
              <button
                type="button"
                class="btn-primary"
                :disabled="!preview || actionableCount === 0 || committing"
                @click="commitImport"
              >
                <Loader2 v-if="committing" class="h-4 w-4 animate-spin" />
                <span>确认导入{{ preview ? ` (${actionableCount})` : '' }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
