<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { Copy, KeyRound, Loader2 } from 'lucide-vue-next';
import { accountsApi } from '@/api/endpoints';
import { useClipboard } from '@/composables/useClipboard';
import { useToast } from '@/composables/useToast';

const props = defineProps<{
  accountId: string;
  hasTotp: boolean;
}>();

const { copy } = useClipboard();
const toast = useToast();

const revealed = ref(false);
const pinned = ref(false);
const code = ref<string | null>(null);
const expiresAt = ref(0);
const remaining = ref(30);
const period = ref(30);
const loading = ref(false);

let hoverTimer: number | null = null;
let leaveTimer: number | null = null;
let tickTimer: number | null = null;
let pinTimer: number | null = null;

const radius = 7;
const circumference = 2 * Math.PI * radius;

const dashOffset = computed(() => {
  const ratio = Math.max(0, Math.min(1, remaining.value / period.value));
  return circumference * (1 - ratio);
});

const ringColor = computed(() => {
  if (remaining.value <= 5) return '#E11D48';
  if (remaining.value <= 10) return '#D97706';
  return '#0891B2';
});

const formattedCode = computed(() => {
  if (!code.value) return '';
  return `${code.value.slice(0, 3)} ${code.value.slice(3)}`;
});

function clearAllTimers(): void {
  if (hoverTimer !== null) {
    window.clearTimeout(hoverTimer);
    hoverTimer = null;
  }
  if (leaveTimer !== null) {
    window.clearTimeout(leaveTimer);
    leaveTimer = null;
  }
  if (tickTimer !== null) {
    window.clearInterval(tickTimer);
    tickTimer = null;
  }
  if (pinTimer !== null) {
    window.clearTimeout(pinTimer);
    pinTimer = null;
  }
}

function stopTick(): void {
  if (tickTimer !== null) {
    window.clearInterval(tickTimer);
    tickTimer = null;
  }
}

function startTick(): void {
  stopTick();
  tickTimer = window.setInterval(() => {
    const left = Math.ceil((expiresAt.value - Date.now()) / 1000);
    if (left <= 0) {
      if (revealed.value) {
        void fetchCode(false);
      } else {
        stopTick();
      }
    } else {
      remaining.value = left;
    }
  }, 500);
}

function hasFreshCache(): boolean {
  return Boolean(code.value) && expiresAt.value - Date.now() > 800;
}

async function fetchCode(copyAfter = false): Promise<void> {
  if (!props.hasTotp) return;
  if (hasFreshCache()) {
    remaining.value = Math.max(1, Math.ceil((expiresAt.value - Date.now()) / 1000));
    startTick();
    if (copyAfter && code.value) {
      await copy(code.value, '2FA 验证码', true);
    }
    return;
  }
  if (loading.value) return;
  loading.value = true;
  try {
    const res = await accountsApi.totp(props.accountId);
    code.value = res.data.code;
    period.value = res.data.period;
    remaining.value = res.data.remainingSeconds;
    expiresAt.value = Date.now() + res.data.remainingSeconds * 1000;
    if (revealed.value) startTick();
    if (copyAfter) {
      await copy(res.data.code, '2FA 验证码', true);
    }
  } catch (err) {
    toast.error('获取 2FA 失败', err instanceof Error ? err.message : undefined);
    revealed.value = false;
    pinned.value = false;
    code.value = null;
    stopTick();
  } finally {
    loading.value = false;
  }
}

function onEnter(): void {
  if (!props.hasTotp) return;
  if (leaveTimer !== null) {
    window.clearTimeout(leaveTimer);
    leaveTimer = null;
  }
  if (hoverTimer !== null) window.clearTimeout(hoverTimer);
  hoverTimer = window.setTimeout(() => {
    hoverTimer = null;
    revealed.value = true;
    void fetchCode(false);
  }, hasFreshCache() ? 0 : 70);
}

function onLeave(): void {
  if (hoverTimer !== null) {
    window.clearTimeout(hoverTimer);
    hoverTimer = null;
  }
  if (pinned.value) return;
  leaveTimer = window.setTimeout(() => {
    leaveTimer = null;
    revealed.value = false;
    stopTick();
  }, 180);
}

async function onClick(): Promise<void> {
  if (!props.hasTotp) return;
  revealed.value = true;
  const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches;
  if (isTouch) {
    pinned.value = true;
    if (pinTimer !== null) window.clearTimeout(pinTimer);
    pinTimer = window.setTimeout(() => {
      pinned.value = false;
      revealed.value = false;
      stopTick();
    }, 12_000);
  }
  await fetchCode(true);
}

onBeforeUnmount(clearAllTimers);
</script>

<template>
  <span v-if="!hasTotp" class="text-xs text-zinc-600 whitespace-nowrap">—</span>
  <button
    v-else
    type="button"
    :title="revealed && code ? '点击复制验证码' : '悬停查看实时 2FA，点击复制'"
    :class="
      revealed && code
        ? 'border-white/15 bg-zinc-950/80 text-zinc-100'
        : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/20 hover:text-zinc-200'
    "
    class="inline-flex h-7 min-w-[116px] cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2 text-xs whitespace-nowrap transition"
    @mouseenter="onEnter"
    @mouseleave="onLeave"
    @focus="onEnter"
    @blur="onLeave"
    @click="onClick"
  >
    <template v-if="revealed && loading && !code">
      <Loader2 class="h-3 w-3 animate-spin" />
      <span class="font-mono text-[11px]">加载中</span>
    </template>
    <template v-else-if="revealed && code">
      <svg class="h-4 w-4 shrink-0 -rotate-90" viewBox="0 0 18 18">
        <circle
          cx="9"
          cy="9"
          :r="radius"
          fill="none"
          stroke="var(--vault-ring-track)"
          stroke-width="2"
        />
        <circle
          cx="9"
          cy="9"
          :r="radius"
          fill="none"
          :stroke="ringColor"
          stroke-width="2"
          stroke-linecap="round"
          :stroke-dasharray="circumference"
          :stroke-dashoffset="dashOffset"
          class="transition-[stroke-dashoffset] duration-500 ease-linear"
        />
      </svg>
      <span class="font-mono text-xs font-semibold tracking-wider text-zinc-100">
        {{ formattedCode }}
      </span>
      <span class="w-5 text-right font-mono text-[10px] text-zinc-400">{{ remaining }}s</span>
      <Copy class="h-2.5 w-2.5 shrink-0 text-zinc-400" />
    </template>
    <template v-else>
      <KeyRound class="h-3 w-3 shrink-0 opacity-70" />
      <span class="font-mono text-xs tracking-widest">••• •••</span>
    </template>
  </button>
</template>
