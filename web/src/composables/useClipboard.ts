import { usePrefsStore } from '@/stores/prefs';
import { useToast } from './useToast';

let clearTimer: number | null = null;

export function useClipboard() {
  const toast = useToast();
  const prefs = usePrefsStore();

  async function copy(text: string, label: string, sensitive = false): Promise<boolean> {
    if (!text) {
      toast.warning(`${label} 为空`);
      return false;
    }

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }

    if (clearTimer !== null) {
      window.clearTimeout(clearTimer);
      clearTimer = null;
    }

    const sec = prefs.clipboardClearSeconds;
    if (sensitive && sec > 0) {
      toast.success(`已复制${label}`, `${sec} 秒后自动尝试清空剪贴板`);
      clearTimer = window.setTimeout(() => {
        navigator.clipboard?.writeText('').catch(() => undefined);
        clearTimer = null;
      }, sec * 1000);
    } else {
      toast.success(`已复制${label}`);
    }

    return true;
  }

  return { copy };
}
