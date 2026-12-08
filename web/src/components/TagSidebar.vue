<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router';
import {
  DatabaseBackup,
  Inbox,
  LayoutGrid,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Settings,
  Trash2,
} from 'lucide-vue-next';
import type { TagDTO } from '@shared/types';
import { useToast } from '@/composables/useToast';
import { useAuthStore } from '@/stores/auth';
import { useTagsStore } from '@/stores/tags';
import { resolveTagIcon } from '@/utils/icons';

defineProps<{ mobileOpen?: boolean }>();
const emit = defineEmits<{
  closeMobile: [];
  createTag: [];
  editTag: [tag: TagDTO];
}>();

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const tagsStore = useTagsStore();
const toast = useToast();
const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

function isActive(path: string): boolean {
  return route.path === path;
}

function navigate(path: string): void {
  emit('closeMobile');
  void router.push(path);
}

async function handleLogout(): Promise<void> {
  await auth.logout();
  tagsStore.reset();
  toast.info('已退出登录');
  void router.replace('/login');
}
</script>

<template>
  <aside class="flex h-full w-60 flex-col border-r border-white/[0.07] bg-[#0F1116]">
    <div class="flex items-center gap-2.5 px-4 py-4">
      <div class="vault-logo-mark flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-zinc-100 text-zinc-950">
        <Lock class="h-4 w-4" />
      </div>
      <div class="min-w-0">
        <h1 class="truncate text-sm font-semibold tracking-tight text-white">Gmail Vault</h1>
        <p v-if="currentHost" class="truncate font-mono text-[10px] text-zinc-500">{{ currentHost }}</p>
      </div>
    </div>

    <div class="flex-1 space-y-5 overflow-y-auto px-2.5 pb-4">
      <nav class="space-y-0.5">
        <button
          type="button"
          :class="
            isActive('/')
              ? 'bg-white/[0.08] text-white'
              : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
          "
          class="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition"
          @click="navigate('/')"
        >
          <span class="flex items-center gap-2.5">
            <LayoutGrid class="h-4 w-4 opacity-75" />
            <span>全部账号</span>
          </span>
          <span class="font-mono text-[11px] text-zinc-500">
            {{ tagsStore.totalCount }}
          </span>
        </button>

        <button
          type="button"
          :class="
            isActive('/untagged')
              ? 'bg-white/[0.08] text-white'
              : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
          "
          class="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition"
          @click="navigate('/untagged')"
        >
          <span class="flex items-center gap-2.5">
            <Inbox class="h-4 w-4 opacity-75" />
            <span>未分类</span>
          </span>
          <span class="font-mono text-[11px] text-zinc-500">
            {{ tagsStore.untaggedCount }}
          </span>
        </button>

        <button
          type="button"
          :class="
            isActive('/trash')
              ? 'bg-white/[0.08] text-white'
              : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
          "
          class="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition"
          @click="navigate('/trash')"
        >
          <span class="flex items-center gap-2.5">
            <Trash2 class="h-4 w-4 opacity-75" />
            <span>回收站</span>
          </span>
          <span
            v-if="tagsStore.trashCount > 0"
            class="font-mono text-[11px] text-rose-400"
          >
            {{ tagsStore.trashCount }}
          </span>
        </button>
      </nav>

      <div>
        <div class="mb-1.5 flex items-center justify-between px-2.5">
          <span class="text-[11px] font-medium text-zinc-500">
            标签
          </span>
          <button
            type="button"
            title="新建标签"
            class="flex h-5 w-5 items-center justify-center rounded text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
            @click="emit('createTag')"
          >
            <Plus class="h-3.5 w-3.5" />
          </button>
        </div>

        <div v-if="tagsStore.tags.length === 0" class="rounded-lg border border-dashed border-white/10 px-3 py-3 text-center">
          <p class="text-xs text-zinc-500">暂无标签</p>
          <button
            type="button"
            class="mt-1.5 text-xs font-medium text-zinc-300 transition hover:text-white"
            @click="emit('createTag')"
          >
            + 新建标签
          </button>
        </div>

        <div v-else class="space-y-0.5">
          <div
            v-for="tag in tagsStore.tags"
            :key="tag.id"
            :class="
              isActive(`/tags/${tag.slug}`)
                ? 'bg-white/[0.08] text-white'
                : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
            "
            class="group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] transition"
          >
            <button
              type="button"
              class="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              @click="navigate(`/tags/${tag.slug}`)"
            >
              <component
                :is="resolveTagIcon(tag.icon)"
                :style="{ color: tag.color }"
                class="h-3.5 w-3.5 shrink-0"
              />
              <span class="truncate font-medium">{{ tag.name }}</span>
            </button>
            <div class="flex items-center gap-1">
              <button
                type="button"
                title="编辑标签"
                class="hidden rounded p-0.5 text-zinc-400 transition hover:bg-white/10 hover:text-white group-hover:inline-flex"
                @click.stop="emit('editTag', tag)"
              >
                <Pencil class="h-3 w-3" />
              </button>
              <span class="font-mono text-[11px] text-zinc-500">
                {{ tag.accountCount }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div class="border-t border-white/[0.07] pt-3">
        <p class="mb-1.5 px-2.5 text-[11px] font-medium text-zinc-500">
          系统
        </p>
        <div class="space-y-0.5">
          <button
            type="button"
            :class="
              isActive('/backups')
                ? 'bg-white/[0.08] text-white'
                : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
            "
            class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition"
            @click="navigate('/backups')"
          >
            <DatabaseBackup class="h-4 w-4 opacity-75" />
            <span>备份与日志</span>
          </button>

          <button
            type="button"
            :class="
              isActive('/settings')
                ? 'bg-white/[0.08] text-white'
                : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
            "
            class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition"
            @click="navigate('/settings')"
          >
            <Settings class="h-4 w-4 opacity-75" />
            <span>设置</span>
          </button>
        </div>
      </div>
    </div>

    <div class="flex items-center justify-between border-t border-white/[0.07] px-3.5 py-3">
      <div class="min-w-0">
        <p class="truncate text-xs font-medium text-zinc-200">
          {{ auth.admin?.username || 'admin' }}
        </p>
        <p class="text-[10px] text-zinc-500">管理员</p>
      </div>
      <button
        type="button"
        title="退出登录"
        class="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition hover:bg-white/[0.08] hover:text-rose-400"
        @click="handleLogout"
      >
        <LogOut class="h-3.5 w-3.5" />
      </button>
    </div>
  </aside>
</template>
