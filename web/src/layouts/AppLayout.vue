<script setup lang="ts">
import { onBeforeUnmount, onMounted, provide, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Menu, Monitor, Moon, Search, Sun } from 'lucide-vue-next';
import type { TagDTO } from '@shared/types';
import CommandPalette from '@/components/CommandPalette.vue';
import TagFormModal from '@/components/TagFormModal.vue';
import TagSidebar from '@/components/TagSidebar.vue';
import { THEME_OPTIONS, usePrefsStore } from '@/stores/prefs';
import { useTagsStore } from '@/stores/tags';

const route = useRoute();
const router = useRouter();
const tagsStore = useTagsStore();
const prefs = usePrefsStore();

const themeIcons = { system: Monitor, light: Sun, dark: Moon } as const;

const mobileOpen = ref(false);
const paletteOpen = ref(false);
const tagModalOpen = ref(false);
const editingTag = ref<TagDTO | null>(null);

function openCreateTag(): void {
  editingTag.value = null;
  tagModalOpen.value = true;
}

function openEditTag(tag: TagDTO): void {
  editingTag.value = tag;
  tagModalOpen.value = true;
}

provide('openCreateTag', openCreateTag);
provide('openEditTag', openEditTag);

async function onTagCreated(): Promise<void> {
  await tagsStore.refresh();
}

async function onTagAssigned(payload: {
  tag: TagDTO;
  count: number;
  navigate: boolean;
}): Promise<void> {
  tagModalOpen.value = false;
  await tagsStore.refresh();
  if (payload.count > 0) {
    tagsStore.bumpAccountsVersion();
  }
  if (payload.navigate) {
    void router.push(`/tags/${payload.tag.slug}`);
  }
}

async function onTagSaved(saved: TagDTO): Promise<void> {
  const wasEditing = editingTag.value;
  tagModalOpen.value = false;
  await tagsStore.refresh();
  if (wasEditing && route.name === 'tag-view' && route.params.slug === wasEditing.slug && saved.slug !== wasEditing.slug) {
    void router.replace(`/tags/${saved.slug}`);
  }
}

async function onTagDeleted(deletedId: string): Promise<void> {
  const deleted = tagsStore.tags.find((t) => t.id === deletedId);
  tagModalOpen.value = false;
  await tagsStore.refresh();
  if (deleted && route.name === 'tag-view' && route.params.slug === deleted.slug) {
    void router.replace('/');
  }
}

function onKeyDown(e: KeyboardEvent): void {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    paletteOpen.value = !paletteOpen.value;
  }
}

onMounted(() => {
  void tagsStore.refresh();
  window.addEventListener('keydown', onKeyDown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
});
</script>

<template>
  <div class="vault-grid-bg flex h-screen overflow-hidden">
    <div class="hidden shrink-0 lg:block">
      <TagSidebar @create-tag="openCreateTag" @edit-tag="openEditTag" />
    </div>

    <Transition name="modal">
      <div
        v-if="mobileOpen"
        class="fixed inset-0 z-50 flex bg-black/70 backdrop-blur-sm lg:hidden"
        @click.self="mobileOpen = false"
      >
        <TagSidebar
          mobile-open
          @close-mobile="mobileOpen = false"
          @create-tag="openCreateTag"
          @edit-tag="openEditTag"
        />
      </div>
    </Transition>

    <div class="flex min-w-0 flex-1 flex-col overflow-hidden">
      <header class="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-[#0F1116]/95 px-3 backdrop-blur-md lg:px-5">
        <div class="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            aria-label="打开菜单"
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300 lg:hidden"
            @click="mobileOpen = true"
          >
            <Menu class="h-4 w-4" />
          </button>
          <button
            type="button"
            class="flex h-8 w-full max-w-[260px] min-w-0 items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 text-xs text-zinc-400 transition hover:border-white/20 hover:text-zinc-200"
            @click="paletteOpen = true"
          >
            <span class="flex min-w-0 items-center gap-2 truncate">
              <Search class="h-3.5 w-3.5 shrink-0" />
              <span class="truncate">搜索账号或标签...</span>
            </span>
            <kbd class="hidden shrink-0 rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] sm:inline">
              Ctrl K
            </kbd>
          </button>
        </div>

        <div class="flex shrink-0 items-center gap-2 text-[11px] text-zinc-500">
          <div class="theme-pill" role="group" aria-label="主题模式">
            <button
              v-for="opt in THEME_OPTIONS"
              :key="opt.value"
              type="button"
              :title="opt.label"
              :class="prefs.themeMode === opt.value ? 'is-active' : ''"
              class="theme-pill-btn"
              @click="prefs.setThemeMode(opt.value)"
            >
              <component :is="themeIcons[opt.value]" class="h-3.5 w-3.5" />
              <span class="hidden sm:inline">{{ opt.value === 'system' ? '自动' : opt.value === 'light' ? '浅色' : '深色' }}</span>
            </button>
          </div>
        </div>
      </header>

      <main class="flex-1 overflow-y-auto px-3 py-3 lg:px-5 lg:py-4">
        <div class="mx-auto max-w-[1440px]">
          <RouterView />
        </div>
      </main>
    </div>

    <CommandPalette :open="paletteOpen" @close="paletteOpen = false" />
    <TagFormModal
      :open="tagModalOpen"
      :tag="editingTag"
      @close="tagModalOpen = false"
      @created="onTagCreated"
      @assigned="onTagAssigned"
      @saved="onTagSaved"
      @deleted="onTagDeleted"
    />
  </div>
</template>
