<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Trash2,
} from 'lucide-vue-next';
import type { AccountDTO } from '@shared/types';
import { accountsApi } from '@/api/endpoints';
import { useClipboard } from '@/composables/useClipboard';
import { useToast } from '@/composables/useToast';
import { formatRelativeTime, STATUS_META } from '@/utils/format';
import TagBadge from './TagBadge.vue';
import TotpCell from './TotpCell.vue';

const props = defineProps<{
  accounts: AccountDTO[];
  loading: boolean;
  selectedIds: string[];
}>();

const emit = defineEmits<{
  'update:selectedIds': [ids: string[]];
  edit: [account: AccountDTO];
  delete: [account: AccountDTO];
}>();

const router = useRouter();
const { copy } = useClipboard();
const toast = useToast();

const revealedSecrets = ref<Record<string, { password: string; totpSecret: string }>>({});
const loadingSecretId = ref<string | null>(null);

const allChecked = computed(
  () => props.accounts.length > 0 && props.accounts.every((a) => props.selectedIds.includes(a.id)),
);

function toggleAll(): void {
  if (allChecked.value) {
    emit('update:selectedIds', []);
  } else {
    emit(
      'update:selectedIds',
      props.accounts.map((a) => a.id),
    );
  }
}

function toggleOne(id: string): void {
  if (props.selectedIds.includes(id)) {
    emit(
      'update:selectedIds',
      props.selectedIds.filter((x) => x !== id),
    );
  } else {
    emit('update:selectedIds', [...props.selectedIds, id]);
  }
}

async function ensureSecret(id: string): Promise<{ password: string; totpSecret: string } | null> {
  if (revealedSecrets.value[id]) {
    return revealedSecrets.value[id];
  }
  loadingSecretId.value = id;
  try {
    const res = await accountsApi.secret(id);
    const data = { password: res.data.password, totpSecret: res.data.totpSecret };
    revealedSecrets.value[id] = data;
    return data;
  } catch (err) {
    toast.error('获取密钥失败', err instanceof Error ? err.message : undefined);
    return null;
  } finally {
    loadingSecretId.value = null;
  }
}

async function toggleReveal(id: string): Promise<void> {
  if (revealedSecrets.value[id]) {
    delete revealedSecrets.value[id];
    return;
  }
  await ensureSecret(id);
}

async function copyPassword(id: string): Promise<void> {
  const secret = await ensureSecret(id);
  if (secret) {
    await copy(secret.password, '密码', true);
  }
}

async function copyFullLine(acc: AccountDTO): Promise<void> {
  const secret = await ensureSecret(acc.id);
  if (secret) {
    const line = `${acc.email}----${secret.password}----${secret.totpSecret}----${acc.region}`;
    await copy(line, '完整四段账号', true);
  }
}
</script>

<template>
  <div class="glass-panel overflow-hidden rounded-xl">
    <!-- Loading & empty shared state -->
    <div v-if="loading && accounts.length === 0" class="py-14 text-center text-xs text-zinc-400">
      <Loader2 class="mx-auto mb-2 h-5 w-5 animate-spin text-zinc-400" />
      正在加载...
    </div>

    <div v-else-if="accounts.length === 0" class="py-14 text-center px-4">
      <p class="text-sm font-medium text-zinc-300">当前视图暂无账号</p>
      <p class="mt-1 text-xs text-zinc-500">可点击「导入」或「新建」添加记录</p>
    </div>

    <template v-else>
      <!-- Desktop compact table -->
      <div class="hidden overflow-x-auto md:block">
        <table class="w-full min-w-[820px] text-left text-sm">
          <thead>
            <tr class="border-b border-white/[0.07] bg-white/[0.025] text-[11px] font-medium text-zinc-400">
              <th class="w-9 px-3 py-2">
                <input
                  type="checkbox"
                  :checked="allChecked"
                  class="h-3.5 w-3.5 cursor-pointer rounded accent-zinc-500"
                  @change="toggleAll"
                />
              </th>
              <th class="px-2.5 py-2">Gmail 账号 / 备注</th>
              <th class="px-2.5 py-2">密码</th>
              <th class="px-2.5 py-2 whitespace-nowrap">2FA（悬停查看）</th>
              <th class="px-2.5 py-2 whitespace-nowrap">地区</th>
              <th class="px-2.5 py-2">标签</th>
              <th class="px-2.5 py-2 whitespace-nowrap">状态</th>
              <th class="px-2.5 py-2 whitespace-nowrap">更新</th>
              <th class="w-24 px-3 py-2 text-right whitespace-nowrap">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-white/[0.05]">
            <tr
              v-for="acc in accounts"
              :key="acc.id"
              :class="selectedIds.includes(acc.id) ? 'bg-white/[0.06]' : 'hover:bg-white/[0.028]'"
              class="group transition"
            >
              <td class="px-3 py-2">
                <input
                  type="checkbox"
                  :checked="selectedIds.includes(acc.id)"
                  class="h-3.5 w-3.5 cursor-pointer rounded accent-zinc-500"
                  @change="toggleOne(acc.id)"
                />
              </td>

              <td class="max-w-[250px] px-2.5 py-2">
                <button
                  type="button"
                  title="点击复制邮箱"
                  class="block max-w-full truncate text-left font-mono text-xs font-medium text-zinc-100 transition hover:text-cyan-300"
                  @click="copy(acc.email, '邮箱')"
                >
                  {{ acc.email }}
                </button>
                <p v-if="acc.note" class="mt-0.5 truncate text-[11px] text-zinc-500" :title="acc.note">
                  {{ acc.note }}
                </p>
              </td>

              <td class="px-2.5 py-2 whitespace-nowrap">
                <div class="inline-flex items-center gap-1">
                  <span class="max-w-[110px] truncate font-mono text-xs text-zinc-300">
                    {{ revealedSecrets[acc.id] ? revealedSecrets[acc.id].password : '••••••••' }}
                  </span>
                  <button
                    type="button"
                    :title="revealedSecrets[acc.id] ? '隐藏密码' : '查看密码'"
                    :disabled="loadingSecretId === acc.id"
                    class="rounded p-1 text-zinc-500 transition hover:bg-white/10 hover:text-white"
                    @click="toggleReveal(acc.id)"
                  >
                    <Loader2 v-if="loadingSecretId === acc.id" class="h-3.5 w-3.5 animate-spin" />
                    <EyeOff v-else-if="revealedSecrets[acc.id]" class="h-3.5 w-3.5" />
                    <Eye v-else class="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="复制密码"
                    class="rounded p-1 text-zinc-500 transition hover:bg-white/10 hover:text-cyan-300"
                    @click="copyPassword(acc.id)"
                  >
                    <Copy class="h-3.5 w-3.5" />
                  </button>
                </div>
              </td>

              <td class="px-2.5 py-2 whitespace-nowrap">
                <TotpCell :account-id="acc.id" :has-totp="acc.hasTotp" />
              </td>

              <td class="px-2.5 py-2 whitespace-nowrap">
                <span
                  v-if="acc.region"
                  class="inline-flex rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[11px] font-medium text-zinc-200"
                >
                  {{ acc.region }}
                </span>
                <span v-else class="text-xs text-zinc-600">—</span>
              </td>

              <td class="max-w-[190px] px-2.5 py-2">
                <div v-if="acc.tags.length > 0" class="flex flex-wrap gap-1">
                  <button
                    v-for="tag in acc.tags"
                    :key="tag.id"
                    type="button"
                    @click="router.push(`/tags/${tag.slug}`)"
                  >
                    <TagBadge :tag="tag" size="xs" clickable />
                  </button>
                </div>
                <span v-else class="text-xs text-zinc-600">未分类</span>
              </td>

              <td class="px-2.5 py-2 whitespace-nowrap">
                <span
                  :class="STATUS_META[acc.status].badge"
                  class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium"
                >
                  <span :class="STATUS_META[acc.status].dot" class="h-1.5 w-1.5 rounded-full" />
                  {{ STATUS_META[acc.status].label }}
                </span>
              </td>

              <td class="px-2.5 py-2 text-[11px] text-zinc-500 whitespace-nowrap">
                {{ formatRelativeTime(acc.updatedAt) }}
              </td>

              <td class="px-3 py-2 text-right whitespace-nowrap">
                <div class="inline-flex items-center gap-0.5">
                  <button
                    type="button"
                    title="复制完整四段格式"
                    class="rounded p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-cyan-300"
                    @click="copyFullLine(acc)"
                  >
                    <Copy class="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="编辑"
                    class="rounded p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
                    @click="emit('edit', acc)"
                  >
                    <Pencil class="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="移入回收站"
                    class="rounded p-1.5 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                    @click="emit('delete', acc)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Mobile compact stacked rows -->
      <div class="md:hidden">
        <div class="flex items-center justify-between border-b border-white/[0.07] bg-white/[0.025] px-3 py-2 text-[11px] text-zinc-400">
          <label class="flex cursor-pointer items-center gap-2 select-none">
            <input
              type="checkbox"
              :checked="allChecked"
              class="h-3.5 w-3.5 rounded accent-zinc-500"
              @change="toggleAll"
            />
            <span>全选本页 ({{ accounts.length }})</span>
          </label>
          <span>轻触邮箱 / 2FA 复制</span>
        </div>

        <div class="divide-y divide-white/[0.06]">
          <div
            v-for="acc in accounts"
            :key="acc.id"
            :class="selectedIds.includes(acc.id) ? 'bg-white/[0.06]' : ''"
            class="space-y-1.5 px-3 py-2.5"
          >
            <div class="flex items-center gap-2">
              <input
                type="checkbox"
                :checked="selectedIds.includes(acc.id)"
                class="h-3.5 w-3.5 shrink-0 rounded accent-zinc-500"
                @change="toggleOne(acc.id)"
              />
              <button
                type="button"
                class="min-w-0 flex-1 truncate text-left font-mono text-xs font-medium text-zinc-100"
                @click="copy(acc.email, '邮箱')"
              >
                {{ acc.email }}
              </button>
              <span
                v-if="acc.region"
                class="shrink-0 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
              >
                {{ acc.region }}
              </span>
              <span
                :class="STATUS_META[acc.status].dot"
                :title="STATUS_META[acc.status].label"
                class="h-2 w-2 shrink-0 rounded-full"
              />
            </div>

            <div class="flex items-center justify-between gap-2 pl-5.5">
              <div class="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  class="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 text-[11px] text-zinc-300"
                  @click="copyPassword(acc.id)"
                >
                  <Copy class="h-3 w-3 opacity-70" />
                  <span>{{ revealedSecrets[acc.id] ? revealedSecrets[acc.id].password.slice(0, 8) : '密码' }}</span>
                </button>
                <button
                  type="button"
                  aria-label="显隐密码"
                  class="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.03] text-zinc-400"
                  @click="toggleReveal(acc.id)"
                >
                  <Loader2 v-if="loadingSecretId === acc.id" class="h-3 w-3 animate-spin" />
                  <EyeOff v-else-if="revealedSecrets[acc.id]" class="h-3 w-3" />
                  <Eye v-else class="h-3 w-3" />
                </button>
                <TotpCell :account-id="acc.id" :has-totp="acc.hasTotp" />
              </div>

              <div class="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  aria-label="编辑"
                  class="rounded p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  @click="emit('edit', acc)"
                >
                  <Pencil class="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="删除"
                  class="rounded p-1.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                  @click="emit('delete', acc)"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div
              v-if="acc.tags.length > 0 || acc.note"
              class="flex flex-wrap items-center gap-1.5 pl-5.5"
            >
              <button
                v-for="tag in acc.tags"
                :key="tag.id"
                type="button"
                @click="router.push(`/tags/${tag.slug}`)"
              >
                <TagBadge :tag="tag" size="xs" clickable />
              </button>
              <span v-if="acc.note" class="min-w-0 flex-1 truncate text-[11px] text-zinc-500">
                {{ acc.note }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
