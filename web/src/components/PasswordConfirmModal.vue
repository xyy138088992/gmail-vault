<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { Loader2, ShieldAlert, X } from 'lucide-vue-next';

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel?: string;
    danger?: boolean;
    loading?: boolean;
    errorMessage?: string;
  }>(),
  {
    confirmLabel: '确认执行',
    danger: true,
    loading: false,
    errorMessage: '',
  },
);

const emit = defineEmits<{
  close: [];
  confirm: [password: string];
}>();

const password = ref('');
const inputRef = ref<HTMLInputElement | null>(null);

watch(
  () => props.open,
  async (val) => {
    if (val) {
      password.value = '';
      await nextTick();
      inputRef.value?.focus();
    }
  },
);

function submit(): void {
  if (!password.value || props.loading) return;
  emit('confirm', password.value);
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="open"
        class="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        @click.self="emit('close')"
      >
        <div class="modal-card glass-panel-strong w-full max-w-md rounded-2xl p-6">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3">
              <div
                :class="
                  danger
                    ? 'border-rose-500/35 bg-rose-500/15 text-rose-300'
                    : 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                "
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
              >
                <ShieldAlert class="h-5 w-5" />
              </div>
              <div>
                <h3 class="text-base font-semibold text-white">{{ title }}</h3>
                <p class="mt-0.5 text-xs text-zinc-400">需要验证管理员密码</p>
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

          <p class="mt-4 rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-2.5 text-sm leading-relaxed text-zinc-300">
            {{ description }}
          </p>

          <form class="mt-4 space-y-4" @submit.prevent="submit">
            <div>
              <label class="mb-1.5 block text-xs font-medium text-zinc-300">管理员密码</label>
              <input
                ref="inputRef"
                v-model="password"
                type="password"
                autocomplete="current-password"
                placeholder="请输入当前管理员登录密码"
                class="vault-input"
              />
              <p v-if="errorMessage" class="mt-1.5 text-xs text-rose-400">{{ errorMessage }}</p>
            </div>

            <div class="flex justify-end gap-2.5 pt-1">
              <button type="button" class="btn-ghost" :disabled="loading" @click="emit('close')">
                取消
              </button>
              <button
                type="submit"
                :disabled="!password || loading"
                :class="danger ? 'btn-danger' : 'btn-primary'"
              >
                <Loader2 v-if="loading" class="h-4 w-4 animate-spin" />
                <span>{{ confirmLabel }}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
