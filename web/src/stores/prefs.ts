import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_OPTIONS: ReadonlyArray<{
  value: ThemeMode;
  label: string;
  description: string;
}> = [
  { value: 'system', label: '跟随系统', description: '随系统外观自动切换' },
  { value: 'light', label: '明亮模式', description: '浅色界面' },
  { value: 'dark', label: '暗黑模式', description: '深色界面' },
];

const STORAGE_KEY = 'gv_prefs_v1';
const DARK_MQ = '(prefers-color-scheme: dark)';

interface StoredPrefs {
  clipboardClearSeconds: number;
  pageSize: number;
  themeMode: ThemeMode;
}

function isValidThemeMode(val: unknown): val is ThemeMode {
  return val === 'system' || val === 'light' || val === 'dark';
}

function readSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia(DARK_MQ).matches;
}

function loadPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPrefs>;
      return {
        clipboardClearSeconds:
          typeof parsed.clipboardClearSeconds === 'number' &&
          parsed.clipboardClearSeconds >= 0 &&
          parsed.clipboardClearSeconds <= 300
            ? parsed.clipboardClearSeconds
            : 20,
        pageSize:
          typeof parsed.pageSize === 'number' && [25, 50, 100].includes(parsed.pageSize)
            ? parsed.pageSize
            : 50,
        themeMode: isValidThemeMode(parsed.themeMode) ? parsed.themeMode : 'system',
      };
    }
  } catch {
    // Ignore storage read errors.
  }
  return { clipboardClearSeconds: 20, pageSize: 50, themeMode: 'system' };
}

export function applyResolvedTheme(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove('light', 'dark');
  root.classList.add(resolved);
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
}

export function initThemeFromStorage(): void {
  const { themeMode } = loadPrefs();
  const resolved: ResolvedTheme =
    themeMode === 'system' ? (readSystemPrefersDark() ? 'dark' : 'light') : themeMode;
  applyResolvedTheme(resolved);
}

let mqBound = false;
const systemPrefersDark = ref(readSystemPrefersDark());

function bindSystemMediaQuery(): void {
  if (mqBound || typeof window === 'undefined' || !window.matchMedia) return;
  mqBound = true;
  const mq = window.matchMedia(DARK_MQ);
  systemPrefersDark.value = mq.matches;
  const onChange = (e: MediaQueryListEvent) => {
    systemPrefersDark.value = e.matches;
  };
  mq.addEventListener('change', onChange);
}

export const usePrefsStore = defineStore('prefs', () => {
  bindSystemMediaQuery();
  const initial = loadPrefs();
  const clipboardClearSeconds = ref(initial.clipboardClearSeconds);
  const pageSize = ref(initial.pageSize);
  const themeMode = ref<ThemeMode>(initial.themeMode);

  const resolvedTheme = computed<ResolvedTheme>(() => {
    if (themeMode.value === 'system') {
      return systemPrefersDark.value ? 'dark' : 'light';
    }
    return themeMode.value;
  });

  watch(
    resolvedTheme,
    (next) => {
      applyResolvedTheme(next);
    },
    { immediate: true },
  );

  watch([clipboardClearSeconds, pageSize, themeMode], ([clearSec, size, mode]) => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ clipboardClearSeconds: clearSec, pageSize: size, themeMode: mode }),
      );
    } catch {
      // Ignore storage write errors.
    }
  });

  function setThemeMode(mode: ThemeMode): void {
    themeMode.value = mode;
  }

  function cycleTheme(): void {
    const order: ThemeMode[] = ['system', 'light', 'dark'];
    const idx = order.indexOf(themeMode.value);
    themeMode.value = order[(idx + 1) % order.length];
  }

  return {
    clipboardClearSeconds,
    pageSize,
    themeMode,
    systemPrefersDark,
    resolvedTheme,
    setThemeMode,
    cycleTheme,
  };
});
