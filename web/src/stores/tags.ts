import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { AccountStatus, TagDTO } from '@shared/types';
import { tagsApi } from '@/api/endpoints';

export const useTagsStore = defineStore('tags', () => {
  const tags = ref<TagDTO[]>([]);
  const totalCount = ref(0);
  const untaggedCount = ref(0);
  const trashCount = ref(0);
  const regions = ref<Array<{ region: string; count: number }>>([]);
  const statusCounts = ref<Record<AccountStatus, number>>({
    active: 0,
    restricted: 0,
    suspended: 0,
    pending: 0,
  });
  const loading = ref(false);
  const accountsVersion = ref(0);

  function bumpAccountsVersion(): void {
    accountsVersion.value += 1;
  }

  const bySlug = computed(() => {
    const map = new Map<string, TagDTO>();
    for (const tag of tags.value) {
      map.set(tag.slug, tag);
    }
    return map;
  });

  async function refresh(): Promise<void> {
    loading.value = true;
    try {
      const res = await tagsApi.overview();
      tags.value = res.data.tags;
      totalCount.value = res.data.totalCount;
      untaggedCount.value = res.data.untaggedCount;
      trashCount.value = res.data.trashCount;
      regions.value = res.data.regions;
      statusCounts.value = res.data.statusCounts;
    } finally {
      loading.value = false;
    }
  }

  function reset(): void {
    tags.value = [];
    totalCount.value = 0;
    untaggedCount.value = 0;
    trashCount.value = 0;
    regions.value = [];
  }

  return {
    tags,
    totalCount,
    untaggedCount,
    trashCount,
    regions,
    statusCounts,
    loading,
    accountsVersion,
    bySlug,
    refresh,
    bumpAccountsVersion,
    reset,
  };
});
