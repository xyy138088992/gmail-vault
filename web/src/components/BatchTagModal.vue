<script setup lang="ts">
import { ref, watch } from 'vue';
import { Loader2, Tags, X } from 'lucide-vue-next';
import type { BatchTagMode } from '@shared/types';
import { accountsApi } from '@/api/endpoints';
import { useToast } from '@/composables/useToast';
import { useTagsStore } from '@/stores/tags';
import TagBadge from './TagBadge.vue';

const props = defineProps<{
  open: boolean;
  accountIds: string[];
}>();

const emit = defineEmits<{
  close: [];
  applied: [];
}>();

const tagsStore = useTagsStore();
const toast = useToast();

const mode = ref<BatchTagMode>('add');
const selectedTagIds = ref<string[]>([]);
const loading = ref(false);

watch(
  () => props.open,
  (val) => {
    if (val) {
      mode.value = 'add';
      selectedTagIds.value = [];
    }
  },
);

function toggleTag(id: string): void {
  selectedTagIds.value = selectedTagIds.value.includes(id)
    ? selectedTagIds.value.filter((t) => t !== id)
    : [...selectedTagIds.value, id];
}

async function apply(): Promise<void> {
  if (loading.value) return;
  if (mode.value !== 'replace' && selectedTagIds.value.length === 0) {
    toast.warning('请至少选择一个标签');
    return;
  }
  loading.value = true;
  try {
    await accountsApi.batchTags(props.accountIds, selectedTagIds.value, mode.value);
    toast.success(`已更新 ${props.accountIds.length} 条账号的标签`);
    emit('applied');
  } catch (err) {
    toast.error('批量调整标签失败', err instanceof Error ? err.message : undefined);
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="open"
        class="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        @click.self="emit('close')"
      >
        <div class="modal-card glass-panel-strong w-full max-w-md rounded-2xl p-6">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2.5">
              <Tags class="h-4.5 w-4.5 text-indigo-400" />
              <h3 class="text-base font-semibold text-white">
                批量调整标签（{{ accountIds.length }} 条）
              </h3>
            </div>
            <button
              type="button"
              class="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              @click="emit('close')"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <div class="mt-4 grid grid-cols-3 gap-1.5">
            <button
              v-for="opt in [
                { value: 'add', label: '追加标签' },
                { value: 'remove', label: '移除标签' },
                { value: 'replace', label: '覆盖替换' },
              ]"
              :key="opt.value"
              type="button"
              :class="
                mode === opt.value
                  ? 'border-indigo-500/70 bg-indigo-500/20 text-white'
                  : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
              "
              class="rounded-lg border py-2 text-xs font-medium transition"
              @click="mode = opt.value as BatchTagMode"
            >
              {{ opt.label }}
            </button>
          </div>

          <div class="mt-4">
            <p v-if="tagsStore.tags.length === 0" class="text-xs text-zinc-500">暂无可选标签</p>
            <div v-else class="flex flex-wrap gap-2">
              <button
                v-for="tag in tagsStore.tags"
                :key="tag.id"
                type="button"
                :class="selectedTagIds.includes(tag.id) ? 'opacity-100 scale-[1.03]' : 'opacity-35 hover:opacity-75'"
                class="transition"
                @click="toggleTag(tag.id)"
              >
                <TagBadge :tag="tag" clickable />
              </button>
            </div>
            <p v-if="mode === 'replace' && selectedTagIds.length === 0" class="mt-2 text-[11px] text-amber-300">
              未选择任何标签时，「覆盖替换」会清空这些账号的全部标签。
            </p>
          </div>

          <div class="mt-6 flex justify-end gap-2">
            <button type="button" class="btn-ghost" :disabled="loading" @click="emit('close')">
              取消
            </button>
            <button type="button" class="btn-primary" :disabled="loading" @click="apply">
              <Loader2 v-if="loading" class="h-4 w-4 animate-spin" />
              <span>确认应用</span>
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
