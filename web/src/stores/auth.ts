import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { AdminMeDTO } from '@shared/types';
import { authApi } from '@/api/endpoints';

export const useAuthStore = defineStore('auth', () => {
  const admin = ref<AdminMeDTO | null>(null);
  const initialized = ref(false);
  const loading = ref(false);

  async function fetchMe(force = false): Promise<boolean> {
    if (initialized.value && !force) {
      return Boolean(admin.value);
    }
    loading.value = true;
    try {
      const res = await authApi.me(true);
      admin.value = res.data;
      return true;
    } catch {
      admin.value = null;
      return false;
    } finally {
      initialized.value = true;
      loading.value = false;
    }
  }

  async function login(username: string, password: string): Promise<void> {
    await authApi.login(username, password);
    await fetchMe(true);
  }

  async function logout(): Promise<void> {
    try {
      await authApi.logout();
    } finally {
      admin.value = null;
      initialized.value = true;
    }
  }

  function clear(): void {
    admin.value = null;
    initialized.value = true;
  }

  return { admin, initialized, loading, fetchMe, login, logout, clear };
});
