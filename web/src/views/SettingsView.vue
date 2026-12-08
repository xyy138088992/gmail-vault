<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { KeyRound, Loader2, Monitor, Moon, SlidersHorizontal, Sun } from 'lucide-vue-next';
import { authApi } from '@/api/endpoints';
import { useToast } from '@/composables/useToast';
import { useAuthStore } from '@/stores/auth';
import { THEME_OPTIONS, usePrefsStore } from '@/stores/prefs';
import { useTagsStore } from '@/stores/tags';

const themeIcons = { system: Monitor, light: Sun, dark: Moon } as const;

const router = useRouter();
const auth = useAuthStore();
const tagsStore = useTagsStore();
const prefs = usePrefsStore();
const toast = useToast();

const currentPassword = ref('');
const newPassword = ref('');
const confirmNewPassword = ref('');
const savingPwd = ref(false);

async function handleChangePassword(): Promise<void> {
  if (savingPwd.value) return;
  if (newPassword.value.length < 8) {
    toast.warning('新密码至少 8 位');
    return;
  }
  if (newPassword.value !== confirmNewPassword.value) {
    toast.warning('两次输入的新密码不一致');
    return;
  }
  savingPwd.value = true;
  try {
    await authApi.changePassword(currentPassword.value, newPassword.value);
    auth.clear();
    tagsStore.reset();
    toast.success('管理员密码已更新', '全部历史会话已失效，请使用新密码重新登录');
    void router.replace('/login');
  } catch (err) {
    toast.error('修改密码失败', err instanceof Error ? err.message : undefined);
  } finally {
    savingPwd.value = false;
  }
}
</script>

<template>
  <div class="mx-auto max-w-3xl space-y-5">
    <section class="glass-panel rounded-xl p-6">
      <div class="flex items-center gap-3">
        <div class="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300">
          <KeyRound class="h-4.5 w-4.5" />
        </div>
        <div>
          <h2 class="text-base font-semibold text-white">修改管理员登录密码</h2>
          <p class="text-xs text-zinc-400">
            当前账号：<span class="font-mono text-zinc-200">{{ auth.admin?.username }}</span> · 修改后将自动踢出全部设备会话
          </p>
        </div>
      </div>

      <form class="mt-5 space-y-4" @submit.prevent="handleChangePassword">
        <div>
          <label class="mb-1.5 block text-xs font-medium text-zinc-300">当前密码</label>
          <input
            v-model="currentPassword"
            type="password"
            autocomplete="current-password"
            class="vault-input"
          />
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="mb-1.5 block text-xs font-medium text-zinc-300">新密码（至少 8 位）</label>
            <input
              v-model="newPassword"
              type="password"
              autocomplete="new-password"
              class="vault-input"
            />
          </div>
          <div>
            <label class="mb-1.5 block text-xs font-medium text-zinc-300">确认新密码</label>
            <input
              v-model="confirmNewPassword"
              type="password"
              autocomplete="new-password"
              class="vault-input"
            />
          </div>
        </div>
        <div class="flex justify-end">
          <button
            type="submit"
            class="btn-primary"
            :disabled="!currentPassword || !newPassword || !confirmNewPassword || savingPwd"
          >
            <Loader2 v-if="savingPwd" class="h-4 w-4 animate-spin" />
            <span>更新密码并重新登录</span>
          </button>
        </div>
      </form>
    </section>

    <section class="glass-panel rounded-xl p-6">
      <div class="flex items-center gap-3">
        <div class="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300">
          <SlidersHorizontal class="h-4.5 w-4.5" />
        </div>
        <div>
          <h2 class="text-base font-semibold text-white">外观与偏好</h2>
          <p class="text-xs text-zinc-400">保存在当前浏览器本地</p>
        </div>
      </div>

      <div class="mt-5">
        <div class="mb-2 flex items-center justify-between">
          <label class="text-xs font-medium text-zinc-300">主题模式</label>
          <span v-if="prefs.themeMode === 'system'" class="text-[11px] text-zinc-500">
            当前系统：{{ prefs.systemPrefersDark ? '深色' : '浅色' }}
          </span>
        </div>
        <div class="grid gap-2.5 sm:grid-cols-3">
          <button
            v-for="opt in THEME_OPTIONS"
            :key="opt.value"
            type="button"
            :class="
              prefs.themeMode === opt.value
                ? 'border-zinc-400/60 bg-white/[0.08] text-white'
                : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:border-white/20 hover:text-zinc-200'
            "
            class="flex items-start gap-2.5 rounded-lg border p-3 text-left transition"
            @click="prefs.setThemeMode(opt.value)"
          >
            <component :is="themeIcons[opt.value]" class="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p class="text-xs font-medium">{{ opt.label }}</p>
              <p class="mt-0.5 text-[11px] opacity-70">{{ opt.description }}</p>
            </div>
          </button>
        </div>
      </div>

      <div class="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label class="mb-1.5 block text-xs font-medium text-zinc-300">
            复制敏感信息后自动清空剪贴板
          </label>
          <select v-model.number="prefs.clipboardClearSeconds" class="vault-input">
            <option :value="10">10 秒</option>
            <option :value="20">20 秒</option>
            <option :value="30">30 秒</option>
            <option :value="60">60 秒</option>
            <option :value="0">不自动清空</option>
          </select>
        </div>

        <div>
          <label class="mb-1.5 block text-xs font-medium text-zinc-300">每页显示条数</label>
          <select v-model.number="prefs.pageSize" class="vault-input">
            <option :value="25">25 条 / 页</option>
            <option :value="50">50 条 / 页</option>
            <option :value="100">100 条 / 页</option>
          </select>
        </div>
      </div>
    </section>
  </div>
</template>
