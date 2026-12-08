import { ref } from 'vue';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

const toasts = ref<ToastItem[]>([]);
let nextId = 1;

function push(tone: ToastTone, title: string, description?: string, durationMs = 3200): void {
  const id = nextId++;
  toasts.value.push({ id, tone, title, description });
  if (toasts.value.length > 5) {
    toasts.value.shift();
  }
  window.setTimeout(() => remove(id), durationMs);
}

function remove(id: number): void {
  const idx = toasts.value.findIndex((t) => t.id === id);
  if (idx !== -1) {
    toasts.value.splice(idx, 1);
  }
}

export function useToast() {
  return {
    toasts,
    remove,
    success: (title: string, description?: string) => push('success', title, description),
    error: (title: string, description?: string) => push('error', title, description, 4600),
    info: (title: string, description?: string) => push('info', title, description),
    warning: (title: string, description?: string) => push('warning', title, description, 4000),
  };
}
