<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Inbox,
  LayoutGrid,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Tags,
  Trash2,
  Upload,
  X,
} from 'lucide-vue-next';
import {
  ACCOUNT_STATUSES,
  type AccountDTO,
  type AccountStatus,
  type PaginationMeta,
  type TagDTO,
} from '@shared/types';
import { accountsApi } from '@/api/endpoints';
import AccountDrawer from '@/components/AccountDrawer.vue';
import AccountTable from '@/components/AccountTable.vue';
import BatchImportModal from '@/components/BatchImportModal.vue';
import BatchTagModal from '@/components/BatchTagModal.vue';
import ExportModal from '@/components/ExportModal.vue';
import { useToast } from '@/composables/useToast';
import { usePrefsStore } from '@/stores/prefs';
import { useTagsStore } from '@/stores/tags';
import { STATUS_META } from '@/utils/format';
import { resolveTagIcon } from '@/utils/icons';

const route = useRoute();
const router = useRouter();
const tagsStore = useTagsStore();
const prefs = usePrefsStore();
const toast = useToast();

const openEditTag = inject<(tag: TagDTO) => void>('openEditTag', () => undefined);

const mode = computed<'all' | 'untagged' | 'tag'>(
  () => (route.meta.mode as 'all' | 'untagged' | 'tag') || 'all',
);
const currentSlug = computed(() =>
  mode.value === 'tag' && typeof route.params.slug === 'string' ? route.params.slug : undefined,
);
const currentTag = computed(() =>
  currentSlug.value ? tagsStore.bySlug.get(currentSlug.value) ?? null : null,
);
const defaultTagIds = computed(() => (currentTag.value ? [currentTag.value.id] : []));

const viewTitle = computed(() => {
  if (mode.value === 'tag') return currentTag.value?.name || currentSlug.value || '标签视图';
  if (mode.value === 'untagged') return '未分类账号';
  return '全部 Gmail 账号';
});

const viewSubtitle = computed(() => {
  if (mode.value === 'tag') {
    return currentTag.value?.description || '在此新增或导入账号将自动归入当前标签';
  }
  if (mode.value === 'untagged') return '尚未分配标签的账号';
  return '';
});

const accounts = ref<AccountDTO[]>([]);
const meta = ref<PaginationMeta>({ page: 1, pageSize: prefs.pageSize, total: 0, totalPages: 1 });
const loading = ref(false);
const selectedIds = ref<string[]>([]);

const searchText = ref(typeof route.query.q === 'string' ? route.query.q : '');
const regionFilter = ref('');
const statusFilter = ref<AccountStatus | ''>('');
const sortBy = ref('updated_desc');
const page = ref(1);

const drawerOpen = ref(false);
const editingAccount = ref<AccountDTO | null>(null);
const importOpen = ref(false);
const exportOpen = ref(false);
const batchTagOpen = ref(false);

let searchTimer: number | null = null;

async function fetchAccounts(): Promise<void> {
  loading.value = true;
  try {
    const res = await accountsApi.list({
      page: page.value,
      pageSize: prefs.pageSize,
      tag: mode.value === 'tag' ? currentSlug.value : undefined,
      untagged: mode.value === 'untagged' ? true : undefined,
      region: regionFilter.value || undefined,
      status: statusFilter.value,
      q: searchText.value.trim() || undefined,
      sort: sortBy.value,
    });
    accounts.value = res.data;
    if (res.meta) meta.value = res.meta;
    const validIds = new Set(res.data.map((a) => a.id));
    selectedIds.value = selectedIds.value.filter((id) => validIds.has(id));
  } catch (err) {
    toast.error('加载账号列表失败', err instanceof Error ? err.message : undefined);
  } finally {
    loading.value = false;
  }
}

async function refreshAll(): Promise<void> {
  await Promise.all([fetchAccounts(), tagsStore.refresh()]);
}

watch(
  () => [route.path, route.query.q] as const,
  ([, q]) => {
    searchText.value = typeof q === 'string' ? q : '';
    regionFilter.value = '';
    statusFilter.value = '';
    page.value = 1;
    selectedIds.value = [];
    void fetchAccounts();
  },
  { immediate: true },
);

watch([regionFilter, statusFilter, sortBy, () => prefs.pageSize], () => {
  page.value = 1;
  void fetchAccounts();
});

watch(
  () => tagsStore.accountsVersion,
  () => {
    void fetchAccounts();
  },
);

watch(searchText, () => {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    page.value = 1;
    void fetchAccounts();
  }, 220);
});

function changePage(next: number): void {
  if (next < 1 || next > meta.value.totalPages) return;
  page.value = next;
  void fetchAccounts();
}

function openCreate(): void {
  editingAccount.value = null;
  drawerOpen.value = true;
}

function openEdit(acc: AccountDTO): void {
  editingAccount.value = acc;
  drawerOpen.value = true;
}

async function handleSoftDelete(acc: AccountDTO): Promise<void> {
  try {
    await accountsApi.softDelete(acc.id);
    toast.success(`已将 ${acc.email} 移入回收站`);
    await refreshAll();
  } catch (err) {
    toast.error('删除失败', err instanceof Error ? err.message : undefined);
  }
}

async function handleBatchSoftDelete(): Promise<void> {
  if (!selectedIds.value.length) return;
  const ids = [...selectedIds.value];
  try {
    await Promise.all(ids.map((id) => accountsApi.softDelete(id)));
    toast.success(`已将 ${ids.length} 条账号移入回收站`);
    selectedIds.value = [];
    await refreshAll();
  } catch (err) {
    toast.error('批量删除部分失败', err instanceof Error ? err.message : undefined);
    await refreshAll();
  }
}

function clearFilters(): void {
  searchText.value = '';
  regionFilter.value = '';
  statusFilter.value = '';
  if (route.query.q) {
    void router.replace({ path: route.path });
  }
}

const hasFilters = computed(
  () => Boolean(searchText.value.trim() || regionFilter.value || statusFilter.value),
);
</script>

<template>
  <div class="space-y-3 pb-16">
    <section
      :style="currentTag ? { borderLeftWidth: '3px', borderLeftColor: currentTag.color } : undefined"
      class="glass-panel rounded-xl px-3.5 py-3 sm:px-4"
    >
      <div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex min-w-0 items-center gap-2.5">
          <div
            :style="
              currentTag
                ? {
                    borderColor: `${currentTag.color}40`,
                    backgroundColor: `${currentTag.color}14`,
                    color: currentTag.color,
                  }
                : undefined
            "
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300"
          >
            <component
              :is="
                currentTag
                  ? resolveTagIcon(currentTag.icon)
                  : mode === 'untagged'
                    ? Inbox
                    : LayoutGrid
              "
              class="h-4 w-4"
            />
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h2 class="truncate text-base font-semibold tracking-tight text-white">
                {{ viewTitle }}
              </h2>
              <span class="shrink-0 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[11px] text-zinc-400">
                {{ meta.total }}
              </span>
              <button
                v-if="currentTag"
                type="button"
                title="编辑标签"
                class="rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
                @click="openEditTag(currentTag)"
              >
                <Pencil class="h-3.5 w-3.5" />
              </button>
            </div>
            <p v-if="viewSubtitle" class="truncate text-[11px] text-zinc-400">{{ viewSubtitle }}</p>
            <div
              v-else-if="mode === 'all'"
              class="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-500"
            >
              <span>总数 <strong class="font-mono text-zinc-200">{{ tagsStore.totalCount }}</strong></span>
              <span class="inline-flex items-center gap-1">
                <span class="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                正常 <strong class="font-mono text-emerald-300">{{ tagsStore.statusCounts.active }}</strong>
              </span>
              <span>标签 <strong class="font-mono text-indigo-300">{{ tagsStore.tags.length }}</strong></span>
              <span
                v-if="tagsStore.statusCounts.restricted + tagsStore.statusCounts.suspended > 0"
                class="inline-flex items-center gap-1"
              >
                <span class="h-1.5 w-1.5 rounded-full bg-amber-400" />
                异常
                <strong class="font-mono text-amber-300">
                  {{ tagsStore.statusCounts.restricted + tagsStore.statusCounts.suspended }}
                </strong>
              </span>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-[auto_1fr_1fr_1.2fr] items-center gap-1.5 sm:flex sm:shrink-0 sm:gap-2">
          <button
            type="button"
            title="刷新"
            class="btn-ghost px-2 py-1.5 text-xs"
            :disabled="loading"
            @click="refreshAll"
          >
            <RefreshCw :class="loading ? 'animate-spin' : ''" class="h-3.5 w-3.5" />
          </button>
          <button type="button" class="btn-ghost px-2.5 py-1.5 text-xs" @click="exportOpen = true">
            <Download class="h-3.5 w-3.5" />
            <span>导出</span>
          </button>
          <button type="button" class="btn-ghost px-2.5 py-1.5 text-xs" @click="importOpen = true">
            <Upload class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">批量导入</span>
            <span class="sm:hidden">导入</span>
          </button>
          <button type="button" class="btn-primary px-2.5 py-1.5 text-xs sm:px-3" @click="openCreate">
            <Plus class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">新建账号</span>
            <span class="sm:hidden">新建</span>
          </button>
        </div>
      </div>

      <div class="mt-2.5 flex flex-col gap-1.5 border-t border-white/[0.06] pt-2.5 sm:flex-row sm:flex-nowrap sm:items-center sm:gap-2">
        <div class="relative min-w-0 flex-1">
          <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            v-model="searchText"
            type="text"
            placeholder="搜索邮箱、备注、地区或辅助邮箱..."
            class="vault-input py-1.5 pl-8 text-xs"
          />
        </div>

        <div class="grid grid-cols-3 gap-1.5 sm:flex sm:shrink-0 sm:flex-nowrap sm:items-center sm:gap-2">
          <select v-model="regionFilter" class="vault-input min-w-0 py-1.5 text-xs sm:w-auto sm:pr-7">
            <option value="">全部地区</option>
            <option v-for="r in tagsStore.regions" :key="r.region" :value="r.region">
              {{ r.region }} ({{ r.count }})
            </option>
          </select>

          <select v-model="statusFilter" class="vault-input min-w-0 py-1.5 text-xs sm:w-auto sm:pr-7">
            <option value="">全部状态</option>
            <option v-for="st in ACCOUNT_STATUSES" :key="st" :value="st">
              {{ STATUS_META[st].label }}
            </option>
          </select>

          <select v-model="sortBy" class="vault-input min-w-0 py-1.5 text-xs sm:w-auto sm:pr-7">
            <option value="updated_desc">最近更新</option>
            <option value="created_desc">最新添加</option>
            <option value="email_asc">邮箱 A-Z</option>
            <option value="email_desc">邮箱 Z-A</option>
            <option value="region_asc">地区排序</option>
          </select>

          <button
            v-if="hasFilters"
            type="button"
            class="btn-ghost col-span-3 px-2.5 py-1.5 text-xs sm:col-span-1"
            @click="clearFilters"
          >
            <X class="h-3.5 w-3.5" /> 清空
          </button>
        </div>
      </div>
    </section>

    <AccountTable
      v-model:selected-ids="selectedIds"
      :accounts="accounts"
      :loading="loading"
      @edit="openEdit"
      @delete="handleSoftDelete"
    />

    <div
      v-if="meta.totalPages > 1"
      class="flex items-center justify-between text-xs text-zinc-400"
    >
      <span>
        第 <strong class="font-mono text-zinc-200">{{ meta.page }}</strong> / {{ meta.totalPages }} 页 · 共
        <strong class="font-mono text-zinc-200">{{ meta.total }}</strong> 条
      </span>
      <div class="flex gap-1.5">
        <button
          type="button"
          class="btn-ghost px-2.5 py-1.5 text-xs"
          :disabled="meta.page <= 1"
          @click="changePage(meta.page - 1)"
        >
          <ChevronLeft class="h-4 w-4" /> 上一页
        </button>
        <button
          type="button"
          class="btn-ghost px-2.5 py-1.5 text-xs"
          :disabled="meta.page >= meta.totalPages"
          @click="changePage(meta.page + 1)"
        >
          下一页 <ChevronRight class="h-4 w-4" />
        </button>
      </div>
    </div>

    <Transition name="modal">
      <div
        v-if="selectedIds.length > 0"
        class="vault-batch-bar fixed inset-x-3 bottom-3 z-40 flex items-center justify-between gap-1.5 rounded-xl border border-white/15 bg-[#171A20] px-3 py-2 shadow-2xl sm:inset-x-auto sm:bottom-5 sm:left-1/2 sm:-translate-x-1/2 sm:gap-2 sm:px-3.5"
      >
        <span class="shrink-0 text-xs font-medium text-zinc-200">
          已选 <strong class="font-mono text-white">{{ selectedIds.length }}</strong>
        </span>
        <div class="hidden h-4 w-px bg-white/12 sm:block" />
        <div class="flex items-center gap-1.5">
          <button type="button" class="btn-ghost px-2.5 py-1 text-xs" @click="batchTagOpen = true">
            <Tags class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">批量标签</span>
            <span class="sm:hidden">标签</span>
          </button>
          <button type="button" class="btn-ghost px-2.5 py-1 text-xs" @click="exportOpen = true">
            <Download class="h-3.5 w-3.5" />
            <span>导出</span>
          </button>
          <button type="button" class="btn-danger px-2.5 py-1 text-xs" @click="handleBatchSoftDelete">
            <Trash2 class="h-3.5 w-3.5" />
            <span>删除</span>
          </button>
          <button
            type="button"
            aria-label="取消选择"
            class="rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
            @click="selectedIds = []"
          >
            <X class="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </Transition>

    <AccountDrawer
      :open="drawerOpen"
      :account="editingAccount"
      :default-tag-ids="defaultTagIds"
      @close="drawerOpen = false"
      @saved="
        drawerOpen = false;
        refreshAll();
      "
      @deleted="
        drawerOpen = false;
        refreshAll();
      "
    />

    <BatchImportModal
      :open="importOpen"
      :default-tag-ids="defaultTagIds"
      @close="importOpen = false"
      @imported="
        importOpen = false;
        refreshAll();
      "
    />

    <BatchTagModal
      :open="batchTagOpen"
      :account-ids="selectedIds"
      @close="batchTagOpen = false"
      @applied="
        batchTagOpen = false;
        selectedIds = [];
        refreshAll();
      "
    />

    <ExportModal
      :open="exportOpen"
      :scope-label="viewTitle"
      :selected-ids="selectedIds"
      :tag-slug="mode === 'tag' ? currentSlug : undefined"
      :untagged="mode === 'untagged'"
      :region="regionFilter"
      :status="statusFilter"
      :q="searchText"
      @close="exportOpen = false"
    />
  </div>
</template>
