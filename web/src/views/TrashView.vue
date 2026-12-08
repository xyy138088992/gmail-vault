<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { Loader2, RotateCcw, Trash2 } from 'lucide-vue-next';
import type { AccountDTO } from '@shared/types';
import { accountsApi } from '@/api/endpoints';
import PasswordConfirmModal from '@/components/PasswordConfirmModal.vue';
import TagBadge from '@/components/TagBadge.vue';
import { useToast } from '@/composables/useToast';
import { useTagsStore } from '@/stores/tags';
import { formatDateTime } from '@/utils/format';

const toast = useToast();
const tagsStore = useTagsStore();

const items = ref<AccountDTO[]>([]);
const loading = ref(false);
const targetDelete = ref<AccountDTO | null>(null);
const deleting = ref(false);
const deleteError = ref('');

async function load(): Promise<void> {
  loading.value = true;
  try {
    const res = await accountsApi.list({ trash: true, page: 1, pageSize: 200 });
    items.value = res.data;
  } catch (err) {
    toast.error('加载回收站失败', err instanceof Error ? err.message : undefined);
  } finally {
    loading.value = false;
  }
}

async function restore(acc: AccountDTO): Promise<void> {
  try {
    await accountsApi.restore(acc.id);
    toast.success(`已恢复账号 ${acc.email}`);
    await Promise.all([load(), tagsStore.refresh()]);
  } catch (err) {
    toast.error('恢复失败', err instanceof Error ? err.message : undefined);
  }
}

async function confirmPermanentDelete(password: string): Promise<void> {
  if (!targetDelete.value) return;
  deleting.value = true;
  deleteError.value = '';
  try {
    await accountsApi.permanentDelete(targetDelete.value.id, password);
    toast.success(`已彻底销毁 ${targetDelete.value.email}`);
    targetDelete.value = null;
    await Promise.all([load(), tagsStore.refresh()]);
  } catch (err) {
    deleteError.value = err instanceof Error ? err.message : '销毁失败';
  } finally {
    deleting.value = false;
  }
}

onMounted(() => {
  void load();
});
</script>

<template>
  <div class="space-y-3">
    <section class="glass-panel rounded-xl px-4 py-3">
      <div class="flex items-center gap-2.5">
        <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300">
          <Trash2 class="h-4 w-4" />
        </div>
        <div>
          <h2 class="text-base font-semibold text-white">回收站</h2>
          <p class="text-[11px] text-zinc-400">
            删除的账号暂存于此，彻底删除需验证管理员密码
          </p>
        </div>
      </div>
    </section>

    <div class="glass-panel overflow-hidden rounded-xl">
      <div v-if="loading" class="py-16 text-center text-xs text-zinc-400">
        <Loader2 class="mx-auto mb-2 h-5 w-5 animate-spin text-rose-400" />
        加载中...
      </div>

      <div v-else-if="items.length === 0" class="py-16 text-center">
        <p class="text-sm font-medium text-zinc-300">回收站为空</p>
      </div>

      <div v-else>
        <div class="hidden overflow-x-auto md:block">
          <table class="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr class="border-b border-white/[0.07] bg-white/[0.025] text-[11px] font-medium text-zinc-400">
                <th class="px-4 py-2">Gmail 账号</th>
                <th class="px-3 py-2">地区</th>
                <th class="px-3 py-2">原标签</th>
                <th class="px-3 py-2">删除时间</th>
                <th class="px-4 py-2 text-right">操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/[0.05]">
              <tr v-for="acc in items" :key="acc.id" class="hover:bg-white/[0.025]">
                <td class="px-4 py-2 font-mono text-xs text-zinc-200">{{ acc.email }}</td>
                <td class="px-3 py-2 font-mono text-xs text-zinc-400">{{ acc.region || '—' }}</td>
                <td class="px-3 py-2">
                  <div class="flex flex-wrap gap-1">
                    <TagBadge v-for="t in acc.tags" :key="t.id" :tag="t" size="xs" />
                    <span v-if="!acc.tags.length" class="text-xs text-zinc-600">—</span>
                  </div>
                </td>
                <td class="px-3 py-2 font-mono text-xs text-zinc-500 whitespace-nowrap">
                  {{ formatDateTime(acc.deletedAt) }}
                </td>
                <td class="px-4 py-2 text-right whitespace-nowrap">
                  <div class="inline-flex gap-1.5">
                    <button
                      type="button"
                      class="btn-ghost px-2.5 py-1 text-xs text-emerald-300"
                      @click="restore(acc)"
                    >
                      <RotateCcw class="h-3.5 w-3.5" /> 恢复
                    </button>
                    <button
                      type="button"
                      class="btn-danger px-2.5 py-1 text-xs"
                      @click="
                        deleteError = '';
                        targetDelete = acc;
                      "
                    >
                      <Trash2 class="h-3.5 w-3.5" /> 彻底删除
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="divide-y divide-white/[0.06] md:hidden">
          <div v-for="acc in items" :key="acc.id" class="space-y-1.5 px-3 py-2.5">
            <div class="flex items-center justify-between gap-2">
              <span class="truncate font-mono text-xs font-medium text-zinc-100">{{ acc.email }}</span>
              <span v-if="acc.region" class="shrink-0 font-mono text-[10px] text-zinc-400">{{ acc.region }}</span>
            </div>
            <div class="flex items-center justify-between gap-2">
              <span class="font-mono text-[11px] text-zinc-500">{{ formatDateTime(acc.deletedAt) }}</span>
              <div class="flex gap-1.5">
                <button type="button" class="btn-ghost px-2 py-1 text-[11px]" @click="restore(acc)">
                  恢复
                </button>
                <button
                  type="button"
                  class="btn-danger px-2 py-1 text-[11px]"
                  @click="
                    deleteError = '';
                    targetDelete = acc;
                  "
                >
                  删除
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <PasswordConfirmModal
      :open="Boolean(targetDelete)"
      title="彻底销毁账号"
      :description="`即将永久删除 ${targetDelete?.email || ''} 及其全部修改历史快照，删除后仅能通过 R2 加密备份或 D1 Time Travel 找回。`"
      confirm-label="确认永久销毁"
      :loading="deleting"
      :error-message="deleteError"
      @close="targetDelete = null"
      @confirm="confirmPermanentDelete"
    />
  </div>
</template>
