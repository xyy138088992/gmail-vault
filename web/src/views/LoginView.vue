<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Eye, EyeOff, Loader2, Lock, Monitor, Moon, Sun, User } from 'lucide-vue-next';
import { ApiClientError } from '@/api/client';
import { useToast } from '@/composables/useToast';
import { useAuthStore } from '@/stores/auth';
import { THEME_OPTIONS, usePrefsStore } from '@/stores/prefs';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const prefs = usePrefsStore();
const toast = useToast();

const themeIcons = { system: Monitor, light: Sun, dark: Moon } as const;
const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

const username = ref('admin');
const password = ref('');
const showPassword = ref(false);
const loading = ref(false);
const errorMessage = ref('');
const lockSeconds = ref(0);
let lockTimer: number | null = null;

function startLockCountdown(seconds: number): void {
  if (lockTimer !== null) window.clearInterval(lockTimer);
  lockSeconds.value = seconds;
  lockTimer = window.setInterval(() => {
    if (lockSeconds.value <= 1) {
      lockSeconds.value = 0;
      if (lockTimer !== null) {
        window.clearInterval(lockTimer);
        lockTimer = null;
      }
    } else {
      lockSeconds.value -= 1;
    }
  }, 1000);
}

async function submit(): Promise<void> {
  if (!username.value.trim() || !password.value || loading.value || lockSeconds.value > 0) return;
  loading.value = true;
  errorMessage.value = '';
  try {
    await auth.login(username.value.trim(), password.value);
    toast.success('已登录');
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/';
    await router.replace(redirect.startsWith('/') ? redirect : '/');
  } catch (err) {
    if (err instanceof ApiClientError) {
      errorMessage.value = err.message;
      const details = err.details as { retryAfterSeconds?: number } | undefined;
      if (err.status === 429 && details?.retryAfterSeconds) {
        startLockCountdown(details.retryAfterSeconds);
      }
    } else {
      errorMessage.value = '登录失败，请稍后重试';
    }
  } finally {
    loading.value = false;
  }
}

onBeforeUnmount(() => {
  if (lockTimer !== null) window.clearInterval(lockTimer);
});
</script>

<template>
  <div class="vault-grid-bg relative flex min-h-screen items-center justify-center p-4">
    <div class="absolute top-4 right-4">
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

    <div class="w-full max-w-sm">
      <div class="glass-panel-strong rounded-xl p-7">
        <div class="flex flex-col items-start">
          <div class="vault-logo-mark flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-zinc-100 text-zinc-950">
            <Lock class="h-4.5 w-4.5" />
          </div>
          <h1 class="mt-4 text-lg font-semibold tracking-tight text-white">
            Gmail Vault
          </h1>
          <p v-if="currentHost" class="mt-0.5 font-mono text-xs text-zinc-500">
            {{ currentHost }}
          </p>
        </div>

        <form class="mt-7 space-y-4" @submit.prevent="submit">
          <div>
            <label class="mb-1.5 block text-xs font-medium text-zinc-300">管理员账号</label>
            <div class="relative">
              <User class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                v-model="username"
                type="text"
                autocomplete="username"
                placeholder="admin"
                class="vault-input pl-10"
              />
            </div>
          </div>

          <div>
            <label class="mb-1.5 block text-xs font-medium text-zinc-300">管理员密码</label>
            <div class="relative">
              <Lock class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="输入管理员登录密码"
                class="vault-input pr-10 pl-10"
              />
              <button
                type="button"
                class="absolute top-1/2 right-3 -translate-y-1/2 text-zinc-500 transition hover:text-zinc-200"
                @click="showPassword = !showPassword"
              >
                <EyeOff v-if="showPassword" class="h-4 w-4" />
                <Eye v-else class="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            v-if="errorMessage"
            class="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-200"
          >
            {{ errorMessage }}
            <span v-if="lockSeconds > 0" class="ml-1 font-mono text-rose-100">
              ({{ lockSeconds }}s)
            </span>
          </div>

          <button
            type="submit"
            :disabled="!username.trim() || !password || loading || lockSeconds > 0"
            class="btn-primary mt-2 w-full py-2.5 text-sm font-medium"
          >
            <Loader2 v-if="loading" class="h-4 w-4 animate-spin" />
            <span>{{ lockSeconds > 0 ? `已锁定 (${lockSeconds}s)` : '登录' }}</span>
          </button>
        </form>
      </div>
    </div>
  </div>
</template>
