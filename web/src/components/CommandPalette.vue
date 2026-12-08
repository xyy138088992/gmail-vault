<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  DatabaseBackup,
  Inbox,
  LayoutGrid,
  Mail,
  Search,
  Settings,
  Trash2,
} from 'lucide-vue-next';
import type { AccountDTO } from '@shared/types';
import { accountsApi } from '@/api/endpoints';
import { useTagsStore } from '@/stores/tags';
import { resolveTagIcon } from '@/utils/icons';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();

const router = useRouter();
const tagsStore = useTagsStore();
const inputRef = ref<HTMLInputElement | null>(null);
const query = ref('');
const results = ref<AccountDTO[]>([]);
const searching = ref(false);
let debounceTimer: number | null = null;

const navItems = [
  { label: '全部账号', path: '/', icon: LayoutGrid },
  { label: '未分类账号', path: '/untagged', icon: Inbox },
  { label: '回收站', path: '/trash', icon: Trash2 },
  { label: 'R2 备份与审计', path: '/backups', icon: DatabaseBackup },
  { label: '安全设置', path: '/settings', icon: Settings },
];

const filteredNav = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return navItems;
  return navItems.filter((n) => n.label.toLowerCase().includes(q));
});

const filteredTags = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return tagsStore.tags;
  return tagsStore.tags.filter(
    (t) => t.name.toLowerCase().includes(q) || t.slug.toLowerCase().includes(q),
  );
});

watch(
  () => props.open,
  async (val) => {
    if (val) {
      query.value = '';
      results.value = [];
      await nextTick();
      inputRef.value?.focus();
    }
  },
);

watch(query, (val) => {
  if (debounceTimer !== null) window.clearTimeout(debounceTimer);
  const trimmed = val.trim();
  if (trimmed.length < 2) {
    results.value = [];
    return;
  }
  debounceTimer = window.setTimeout(async () => {
    searching.value = true;
    try {
      const res = await accountsApi.list({ q: trimmed, page: 1, pageSize: 8 });
      results.value = res.data;
    } catch {
      results.value = [];
    } finally {
      searching.value = false;
    }
  }, 180);
});

function go(path: string, q?: string): void {
  emit('close');
  void router.push(q ? { path, query: { q } } : { path });
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="open"
        class="fixed inset-0 z-[80] flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-sm"
        @click.self="emit('close')"
        @keydown.esc="emit('close')"
      >
        <div class="modal-card glass-panel-strong w-full max-w-xl overflow-hidden rounded-2xl">
          <div class="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
            <Search class="h-4 w-4 text-zinc-400" />
            <input
              ref="inputRef"
              v-model="query"
              type="text"
              placeholder="快速跳转标签视图，或输入邮箱/地区/备注搜索账号..."
              class="w-full bg-transparent text-sm text-white placeholder-zinc-500 outline-none"
            />
            <kbd class="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
              ESC
            </kbd>
          </div>

          <div class="max-h-[55vh] space-y-4 overflow-y-auto p-3">
            <div v-if="results.length > 0">
              <p class="px-2 pb-1 text-[11px] font-medium text-zinc-500">匹配账号</p>
              <button
                v-for="acc in results"
                :key="acc.id"
                type="button"
                class="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-zinc-200 transition hover:bg-white/8"
                @click="go('/', acc.email)"
              >
                <span class="flex items-center gap-2.5 truncate">
                  <Mail class="h-4 w-4 shrink-0 text-indigo-400" />
                  <span class="truncate font-mono text-xs">{{ acc.email }}</span>
                </span>
                <span class="font-mono text-[11px] text-zinc-500">{{ acc.region || '—' }}</span>
              </button>
            </div>
            <p v-else-if="searching" class="px-3 py-2 text-xs text-zinc-500">搜索中...</p>

            <div v-if="filteredTags.length > 0">
              <p class="px-2 pb-1 text-[11px] font-medium text-zinc-500">标签独立视图</p>
              <button
                v-for="tag in filteredTags"
                :key="tag.id"
                type="button"
                class="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-zinc-200 transition hover:bg-white/8"
                @click="go(`/tags/${tag.slug}`)"
              >
                <span class="flex items-center gap-2.5">
                  <component :is="resolveTagIcon(tag.icon)" :style="{ color: tag.color }" class="h-4 w-4" />
                  <span>{{ tag.name }}</span>
                </span>
                <span class="rounded-full bg-white/6 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
                  {{ tag.accountCount }}
                </span>
              </button>
            </div>

            <div v-if="filteredNav.length > 0">
              <p class="px-2 pb-1 text-[11px] font-medium text-zinc-500">快捷导航</p>
              <button
                v-for="item in filteredNav"
                :key="item.path"
                type="button"
                class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-zinc-300 transition hover:bg-white/8 hover:text-white"
                @click="go(item.path)"
              >
                <component :is="item.icon" class="h-4 w-4 text-zinc-400" />
                <span>{{ item.label }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
