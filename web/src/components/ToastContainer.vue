<script setup lang="ts">
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-vue-next';
import { useToast, type ToastTone } from '@/composables/useToast';

const { toasts, remove } = useToast();

const toneClasses: Record<ToastTone, string> = {
  success: 'border-emerald-500/35 bg-emerald-950/75 text-emerald-100',
  error: 'border-rose-500/40 bg-rose-950/80 text-rose-100',
  warning: 'border-amber-500/40 bg-amber-950/80 text-amber-100',
  info: 'border-indigo-500/35 bg-indigo-950/80 text-indigo-100',
};

const iconMap = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};
</script>

<template>
  <Teleport to="body">
    <div class="pointer-events-none fixed right-4 bottom-4 z-[90] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
      <TransitionGroup name="modal">
        <div
          v-for="item in toasts"
          :key="item.id"
          :class="toneClasses[item.tone]"
          class="pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 shadow-2xl backdrop-blur-xl"
        >
          <component :is="iconMap[item.tone]" class="mt-0.5 h-4 w-4 shrink-0" />
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium leading-snug">{{ item.title }}</p>
            <p v-if="item.description" class="mt-0.5 text-xs opacity-80">
              {{ item.description }}
            </p>
          </div>
          <button
            type="button"
            class="rounded-md p-0.5 opacity-60 transition hover:bg-white/10 hover:opacity-100"
            @click="remove(item.id)"
          >
            <X class="h-3.5 w-3.5" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
