<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { Check, Loader2, Search, Trash2, X } from 'lucide-vue-next';
import { TAG_COLOR_PRESETS, TAG_ICON_PRESETS } from '@shared/schemas';
import { ACCOUNT_STATUSES, type AccountDTO, type AccountStatus, type TagDTO } from '@shared/types';
import { accountsApi, tagsApi } from '@/api/endpoints';
import { useToast } from '@/composables/useToast';
import { useTagsStore } from '@/stores/tags';
import { STATUS_META } from '@/utils/format';
import { resolveTagIcon } from '@/utils/icons';
import TagBadge from './TagBadge.vue';

const props = defineProps<{
  open: boolean;
  tag?: TagDTO | null;
}>();

const emit = defineEmits<{
  close: [];
  saved: [tag: TagDTO];
  created: [tag: TagDTO];
  assigned: [payload: { tag: TagDTO; count: number; navigate: boolean }];
  deleted: [id: string];
}>();

const toast = useToast();
const tagsStore = useTagsStore();

const step = ref<'form' | 'assign'>('form');
const createdTag = ref<TagDTO | null>(null);
const saving = ref(false);
const deleting = ref(false);
const confirmDelete = ref(false);

const form = reactive({
  name: '',
  color: '#6366F1',
  icon: 'tag',
  description: '',
});

const poolAccounts = ref<AccountDTO[]>([]);
const poolTotal = ref(0);
const loadingPool = ref(false);
const assigning = ref(false);
const searchText = ref('');
const regionFilter = ref('');
const statusFilter = ref<AccountStatus | ''>('');
const selectedIds = ref<string[]>([]);
let searchTimer: number | null = null;

const selectedSet = computed(() => new Set(selectedIds.value));

const allVisibleChecked = computed(
  () =>
    poolAccounts.value.length > 0 &&
    poolAccounts.value.every((acc) => selectedSet.value.has(acc.id)),
);

const hasPoolFilters = computed(() =>
  Boolean(searchText.value.trim() || regionFilter.value || statusFilter.value),
);

function resetPoolState(): void {
  poolAccounts.value = [];
  poolTotal.value = 0;
  searchText.value = '';
  regionFilter.value = '';
  statusFilter.value = '';
  selectedIds.value = [];
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
    searchTimer = null;
  }
}

watch(
  () => [props.open, props.tag] as const,
  ([isOpen, target]) => {
    if (!isOpen) return;
    step.value = 'form';
    createdTag.value = null;
    confirmDelete.value = false;
    form.name = target?.name ?? '';
    form.color = target?.color ?? '#6366F1';
    form.icon = target?.icon ?? 'tag';
    form.description = target?.description ?? '';
    resetPoolState();
  },
);

async function loadUntaggedPool(): Promise<void> {
  loadingPool.value = true;
  try {
    const res = await accountsApi.list({
      untagged: true,
      q: searchText.value.trim() || undefined,
      region: regionFilter.value || undefined,
      status: statusFilter.value,
      page: 1,
      pageSize: 200,
      sort: 'updated_desc',
    });
    poolAccounts.value = res.data;
    poolTotal.value = res.meta?.total ?? res.data.length;
  } catch (err) {
    toast.error('加载未分类号池失败', err instanceof Error ? err.message : undefined);
  } finally {
    loadingPool.value = false;
  }
}

watch([regionFilter, statusFilter], () => {
  if (step.value === 'assign') {
    void loadUntaggedPool();
  }
});

watch(searchText, () => {
  if (step.value !== 'assign') return;
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    void loadUntaggedPool();
  }, 180);
});

function clearPoolFilters(): void {
  searchText.value = '';
  regionFilter.value = '';
  statusFilter.value = '';
  void loadUntaggedPool();
}

function toggleOne(id: string): void {
  if (selectedSet.value.has(id)) {
    selectedIds.value = selectedIds.value.filter((x) => x !== id);
  } else {
    selectedIds.value = [...selectedIds.value, id];
  }
}

function toggleAllVisible(): void {
  const visibleIds = poolAccounts.value.map((a) => a.id);
  if (allVisibleChecked.value) {
    const removeSet = new Set(visibleIds);
    selectedIds.value = selectedIds.value.filter((id) => !removeSet.has(id));
  } else {
    const merged = new Set(selectedIds.value);
    for (const id of visibleIds) merged.add(id);
    selectedIds.value = [...merged];
  }
}

async function submit(): Promise<void> {
  const name = form.name.trim();
  if (!name || saving.value) return;
  saving.value = true;
  try {
    if (props.tag) {
      const res = await tagsApi.update(props.tag.id, {
        name,
        color: form.color,
        icon: form.icon,
        description: form.description.trim(),
      });
      toast.success('标签已更新');
      emit('saved', res.data);
      return;
    }

    const res = await tagsApi.create({
      name,
      color: form.color,
      icon: form.icon,
      description: form.description.trim(),
    });
    createdTag.value = res.data;
    toast.success(`已创建标签「${res.data.name}」`);
    emit('created', res.data);
    step.value = 'assign';
    await loadUntaggedPool();
  } catch (err) {
    toast.error('保存标签失败', err instanceof Error ? err.message : undefined);
  } finally {
    saving.value = false;
  }
}

async function finishAssign(navigate: boolean): Promise<void> {
  if (!createdTag.value || assigning.value) return;
  const count = selectedIds.value.length;
  if (count === 0) {
    emit('assigned', { tag: createdTag.value, count: 0, navigate });
    return;
  }

  assigning.value = true;
  try {
    await accountsApi.batchTags(selectedIds.value, [createdTag.value.id], 'add');
    toast.success(`已将 ${count} 个账号加入「${createdTag.value.name}」`);
    emit('assigned', { tag: createdTag.value, count, navigate });
  } catch (err) {
    toast.error('添加账号到标签失败', err instanceof Error ? err.message : undefined);
  } finally {
    assigning.value = false;
  }
}

async function handleDelete(): Promise<void> {
  if (!props.tag || deleting.value) return;
  if (!confirmDelete.value) {
    confirmDelete.value = true;
    return;
  }
  deleting.value = true;
  try {
    await tagsApi.remove(props.tag.id);
    toast.success(`已删除标签「${props.tag.name}」`, '所属账号未被删除');
    emit('deleted', props.tag.id);
  } catch (err) {
    toast.error('删除标签失败', err instanceof Error ? err.message : undefined);
  } finally {
    deleting.value = false;
  }
}

onBeforeUnmount(() => {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
});
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="open"
        class="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        @click.self="emit('close')"
      >
        <div
          :class="step === 'assign' ? 'max-w-2xl' : 'max-w-md'"
          class="modal-card glass-panel-strong flex max-h-[88vh] w-full flex-col overflow-hidden rounded-xl transition-[max-width] duration-200"
        >
          <div class="flex items-center justify-between border-b border-white/8 px-6 py-4">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-base font-semibold text-white">
                  {{ tag ? '编辑标签' : step === 'form' ? '新建标签' : '从未分类号池添加账号' }}
                </h3>
                <TagBadge v-if="step === 'assign' && createdTag" :tag="createdTag" size="xs" />
              </div>
              <p v-if="!tag" class="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-500">
                <span :class="step === 'form' ? 'text-zinc-200 font-medium' : 'text-emerald-400'">
                  <Check v-if="step === 'assign'" class="mr-0.5 inline h-3 w-3" />1. 标签信息
                </span>
                <span>/</span>
                <span :class="step === 'assign' ? 'text-zinc-200 font-medium' : ''">
                  2. 选取账号（可选）
                </span>
              </p>
            </div>
            <button
              type="button"
              class="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
              @click="emit('close')"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <form v-if="step === 'form'" class="space-y-4 overflow-y-auto p-6" @submit.prevent="submit">
            <div class="flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.025] px-4 py-2.5">
              <span class="text-xs text-zinc-400">预览</span>
              <span
                :style="{
                  borderColor: `${form.color}40`,
                  backgroundColor: `${form.color}14`,
                  color: 'var(--vault-tag-text)',
                }"
                class="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-medium"
              >
                <component :is="resolveTagIcon(form.icon)" :style="{ color: form.color }" class="h-3.5 w-3.5" />
                {{ form.name.trim() || '标签名' }}
              </span>
            </div>

            <div>
              <label class="mb-1.5 block text-xs font-medium text-zinc-300">标签名称 *</label>
              <input
                v-model="form.name"
                type="text"
                maxlength="40"
                placeholder="例如：Antigravity、主力号、美区"
                class="vault-input"
              />
            </div>

            <div>
              <label class="mb-1.5 block text-xs font-medium text-zinc-300">颜色</label>
              <div class="flex flex-wrap items-center gap-2">
                <button
                  v-for="color in TAG_COLOR_PRESETS"
                  :key="color"
                  type="button"
                  :style="{
                    backgroundColor: color,
                    boxShadow: form.color === color ? `0 0 0 2px var(--vault-surface-strong), 0 0 0 4px ${color}` : 'none',
                  }"
                  class="h-6 w-6 rounded-full transition hover:scale-110"
                  @click="form.color = color"
                />
                <input
                  v-model="form.color"
                  type="color"
                  title="自定义颜色"
                  class="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent"
                />
              </div>
            </div>

            <div>
              <label class="mb-1.5 block text-xs font-medium text-zinc-300">图标</label>
              <div class="grid grid-cols-6 gap-2">
                <button
                  v-for="iconName in TAG_ICON_PRESETS"
                  :key="iconName"
                  type="button"
                  :style="
                    form.icon === iconName
                      ? { borderColor: `${form.color}99`, backgroundColor: `${form.color}20`, color: form.color }
                      : undefined
                  "
                  class="flex h-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-zinc-400 transition hover:border-white/25 hover:text-white"
                  @click="form.icon = iconName"
                >
                  <component :is="resolveTagIcon(iconName)" class="h-4 w-4" />
                </button>
              </div>
            </div>

            <div>
              <label class="mb-1.5 block text-xs font-medium text-zinc-300">备注描述（可选）</label>
              <textarea
                v-model="form.description"
                rows="2"
                maxlength="200"
                placeholder="记录用途说明"
                class="vault-input resize-none"
              />
            </div>

            <div class="flex items-center justify-between pt-2">
              <button
                v-if="tag"
                type="button"
                class="btn-danger px-3 py-2 text-xs"
                :disabled="deleting"
                @click="handleDelete"
              >
                <Loader2 v-if="deleting" class="h-3.5 w-3.5 animate-spin" />
                <Trash2 v-else class="h-3.5 w-3.5" />
                <span>{{ confirmDelete ? '再次点击确认删除（不删账号）' : '删除标签' }}</span>
              </button>
              <div v-else />

              <div class="flex gap-2">
                <button type="button" class="btn-ghost" :disabled="saving" @click="emit('close')">
                  取消
                </button>
                <button type="submit" class="btn-primary" :disabled="!form.name.trim() || saving">
                  <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
                  <span>{{ tag ? '保存' : '创建并下一步' }}</span>
                </button>
              </div>
            </div>
          </form>

          <div v-else class="flex min-h-0 flex-1 flex-col">
            <div class="space-y-3 border-b border-white/8 px-6 py-4">
              <div class="flex flex-col gap-2 sm:flex-row">
                <div class="relative flex-1">
                  <Search class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    v-model="searchText"
                    type="text"
                    placeholder="查找邮箱、备注、地区或辅助邮箱..."
                    class="vault-input py-1.5 pl-8.5 text-xs"
                  />
                </div>
                <div class="flex gap-2">
                  <select v-model="regionFilter" class="vault-input w-auto py-1.5 text-xs">
                    <option value="">全部地区</option>
                    <option v-for="r in tagsStore.regions" :key="r.region" :value="r.region">
                      {{ r.region }}
                    </option>
                  </select>
                  <select v-model="statusFilter" class="vault-input w-auto py-1.5 text-xs">
                    <option value="">全部状态</option>
                    <option v-for="st in ACCOUNT_STATUSES" :key="st" :value="st">
                      {{ STATUS_META[st].label }}
                    </option>
                  </select>
                  <button
                    v-if="hasPoolFilters"
                    type="button"
                    class="btn-ghost px-2.5 py-1.5 text-xs"
                    @click="clearPoolFilters"
                  >
                    清空
                  </button>
                </div>
              </div>

              <div class="flex items-center justify-between text-xs text-zinc-400">
                <label class="flex cursor-pointer items-center gap-2 select-none">
                  <input
                    type="checkbox"
                    :checked="allVisibleChecked"
                    :disabled="poolAccounts.length === 0"
                    class="h-3.5 w-3.5 rounded accent-indigo-500"
                    @change="toggleAllVisible"
                  />
                  <span>
                    全选当前结果（{{ poolAccounts.length
                    }}{{ poolTotal > poolAccounts.length ? ` / 共 ${poolTotal}` : '' }}）
                  </span>
                </label>
                <div class="flex items-center gap-2.5">
                  <span v-if="selectedIds.length > 0" class="font-medium text-zinc-200">
                    已选 <strong class="font-mono">{{ selectedIds.length }}</strong> 条
                  </span>
                  <button
                    v-if="selectedIds.length > 0"
                    type="button"
                    class="text-zinc-400 underline-offset-2 hover:text-white hover:underline"
                    @click="selectedIds = []"
                  >
                    清空已选
                  </button>
                </div>
              </div>
              <p v-if="poolTotal > poolAccounts.length" class="text-[11px] text-zinc-500">
                未分类号池共 {{ poolTotal }} 条，当前显示前 {{ poolAccounts.length }} 条，可通过搜索或地区筛选精确定位。
              </p>
            </div>

            <div class="min-h-[200px] flex-1 overflow-y-auto px-6 py-3">
              <div v-if="loadingPool" class="flex items-center justify-center py-12 text-xs text-zinc-400">
                <Loader2 class="mr-2 h-4 w-4 animate-spin" /> 加载未分类号池...
              </div>
              <div v-else-if="poolAccounts.length === 0" class="py-12 text-center">
                <p class="text-sm text-zinc-300">
                  {{ hasPoolFilters ? '没有匹配的未分类账号' : '未分类号池为空' }}
                </p>
                <button
                  v-if="hasPoolFilters"
                  type="button"
                  class="mt-2 text-xs text-zinc-400 underline underline-offset-2 hover:text-white"
                  @click="clearPoolFilters"
                >
                  清空筛选条件
                </button>
              </div>
              <div v-else class="divide-y divide-white/[0.06] rounded-lg border border-white/8">
                <label
                  v-for="acc in poolAccounts"
                  :key="acc.id"
                  :class="selectedSet.has(acc.id) ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'"
                  class="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 transition"
                >
                  <div class="flex min-w-0 flex-1 items-center gap-3">
                    <input
                      type="checkbox"
                      :checked="selectedSet.has(acc.id)"
                      class="h-3.5 w-3.5 shrink-0 rounded accent-indigo-500"
                      @change="toggleOne(acc.id)"
                    />
                    <div class="min-w-0 flex-1">
                      <p class="truncate font-mono text-xs font-medium text-zinc-100">
                        {{ acc.email }}
                      </p>
                      <p v-if="acc.note" class="mt-0.5 truncate text-[11px] text-zinc-500">
                        {{ acc.note }}
                      </p>
                    </div>
                  </div>
                  <div class="flex shrink-0 items-center gap-2 text-[11px]">
                    <span v-if="acc.hasTotp" class="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-zinc-400">
                      2FA
                    </span>
                    <span v-if="acc.region" class="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-zinc-300">
                      {{ acc.region }}
                    </span>
                    <span class="inline-flex items-center gap-1 text-zinc-400">
                      <span :class="STATUS_META[acc.status].dot" class="h-1.5 w-1.5 rounded-full" />
                      {{ STATUS_META[acc.status].label }}
                    </span>
                  </div>
                </label>
              </div>
            </div>

            <div class="flex items-center justify-between border-t border-white/8 px-6 py-4">
              <button
                type="button"
                class="btn-ghost text-xs"
                :disabled="assigning"
                @click="emit('close')"
              >
                跳过
              </button>
              <div class="flex gap-2">
                <button
                  v-if="selectedIds.length > 0"
                  type="button"
                  class="btn-ghost text-xs"
                  :disabled="assigning"
                  @click="finishAssign(false)"
                >
                  仅加入 ({{ selectedIds.length }})
                </button>
                <button
                  type="button"
                  class="btn-primary text-xs"
                  :disabled="assigning"
                  @click="finishAssign(true)"
                >
                  <Loader2 v-if="assigning" class="h-3.5 w-3.5 animate-spin" />
                  <span>
                    {{
                      selectedIds.length > 0
                        ? `加入并查看 (${selectedIds.length})`
                        : '进入标签视图'
                    }}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
