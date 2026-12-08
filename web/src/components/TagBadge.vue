<script setup lang="ts">
import type { TagSummary } from '@shared/types';
import { resolveTagIcon } from '@/utils/icons';

defineProps<{
  tag: TagSummary;
  size?: 'xs' | 'sm';
  clickable?: boolean;
}>();
</script>

<template>
  <span
    :style="{
      borderColor: `${tag.color}40`,
      backgroundColor: `${tag.color}14`,
      color: 'var(--vault-tag-text)',
    }"
    :class="[
      size === 'xs' ? 'px-2 py-0.5 text-[11px] gap-1' : 'px-2.5 py-0.5 text-xs gap-1.5',
      clickable ? 'cursor-pointer transition hover:opacity-85' : '',
    ]"
    class="inline-flex items-center rounded-md border font-medium whitespace-nowrap"
  >
    <component :is="resolveTagIcon(tag.icon)" :style="{ color: tag.color }" class="h-3 w-3 shrink-0" />
    <span>{{ tag.name }}</span>
  </span>
</template>
