<script setup lang="ts">
import { inject, reactive, ref, watch } from 'vue';
import {
  Copy,
  Dices,
  Eye,
  EyeOff,
  History,
  Loader2,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-vue-next';
import { normalizeTotpSecret } from '@shared/parser';
import {
  ACCOUNT_STATUSES,
  type AccountDTO,
  type AccountHistoryDTO,
  type AccountHistorySnapshotDTO,
  type AccountStatus,
} from '@shared/types';
import { accountsApi } from '@/api/endpoints';
import { useClipboard } from '@/composables/useClipboard';
import { useToast } from '@/composables/useToast';
import { useTagsStore } from '@/stores/tags';
import {
  FIELD_LABELS,
  formatDateTime,
  generateStrongPassword,
  HISTORY_ACTION_LABELS,
  STATUS_META,
} from '@/utils/format';
import TagBadge from './TagBadge.vue';

const props = defineProps<{
  open: boolean;
  account: AccountDTO | null;
  defaultTagIds?: string[];
}>();

const emit = defineEmits<{
  close: [];
  saved: [];
  deleted: [];
}>();

const tagsStore = useTagsStore();
const toast = useToast();
const { copy } = useClipboard();
const openCreateTag = inject<() => void>('openCreateTag', () => undefined);

const REGION_PRESETS = ['US', 'HK', 'JP', 'SG', 'UK', 'TW', 'DE', 'CA'];

const activeTab = ref<'info' | 'history'>('info');
const saving = ref(false);
const loadingSecret = ref(false);
const secretLoaded = ref(false);
const showPassword = ref(false);
const showTotp = ref(false);
const totpError = ref('');

const historyList = ref<AccountHistoryDTO[]>([]);
const loadingHistory = ref(false);
const revealedSnapshots = ref<Record<string, AccountHistorySnapshotDTO>>({});
const revealingId = ref<string | null>(null);

const form = reactive({
  email: '',
  password: '',
  totpSecret: '',
  region: 'US',
  recoveryEmail: '',
  status: 'active' as AccountStatus,
  note: '',
  tagIds: [] as string[],
});

let originalPassword = '';
let originalTotp = '';

watch(
  () => [props.open, props.account] as const,
  async ([isOpen, acc]) => {
    if (!isOpen) return;
    activeTab.value = 'info';
    showPassword.value = false;
    showTotp.value = false;
    totpError.value = '';
    historyList.value = [];
    revealedSnapshots.value = {};
    originalPassword = '';
    originalTotp = '';

    if (acc) {
      form.email = acc.email;
      form.password = '';
      form.totpSecret = '';
      form.region = acc.region;
      form.recoveryEmail = acc.recoveryEmail;
      form.status = acc.status;
      form.note = acc.note;
      form.tagIds = acc.tags.map((t) => t.id);
      secretLoaded.value = false;
      await loadSecret(acc.id);
    } else {
      form.email = '';
      form.password = '';
      form.totpSecret = '';
      form.region = 'US';
      form.recoveryEmail = '';
      form.status = 'active';
      form.note = '';
      form.tagIds = [...(props.defaultTagIds ?? [])];
      secretLoaded.value = true;
    }
  },
);

async function loadSecret(id: string): Promise<void> {
  loadingSecret.value = true;
  try {
    const res = await accountsApi.secret(id);
    form.password = res.data.password;
    form.totpSecret = res.data.totpSecret;
    originalPassword = res.data.password;
    originalTotp = res.data.totpSecret;
    secretLoaded.value = true;
  } catch (err) {
    toast.error('解密密钥失败', err instanceof Error ? err.message : undefined);
  } finally {
    loadingSecret.value = false;
  }
}

async function switchToHistory(): Promise<void> {
  activeTab.value = 'history';
  if (!props.account || historyList.value.length > 0) return;
  loadingHistory.value = true;
  try {
    const res = await accountsApi.history(props.account.id);
    historyList.value = res.data;
  } catch (err) {
    toast.error('加载历史失败', err instanceof Error ? err.message : undefined);
  } finally {
    loadingHistory.value = false;
  }
}

async function revealSnapshot(historyId: string): Promise<void> {
  if (!props.account || revealingId.value) return;
  if (revealedSnapshots.value[historyId]) {
    delete revealedSnapshots.value[historyId];
    return;
  }
  revealingId.value = historyId;
  try {
    const res = await accountsApi.historySnapshot(props.account.id, historyId);
    revealedSnapshots.value[historyId] = res.data;
  } catch (err) {
    toast.error('解密快照失败', err instanceof Error ? err.message : undefined);
  } finally {
    revealingId.value = null;
  }
}

function toggleTag(id: string): void {
  form.tagIds = form.tagIds.includes(id)
    ? form.tagIds.filter((t) => t !== id)
    : [...form.tagIds, id];
}

function validateTotp(): boolean {
  const check = normalizeTotpSecret(form.totpSecret);
  if (check.error) {
    totpError.value = check.error;
    return false;
  }
  totpError.value = '';
  return true;
}

async function save(): Promise<void> {
  if (saving.value) return;
  if (!form.email.trim()) {
    toast.warning('请填写 Gmail 邮箱');
    return;
  }
  if (!props.account && !form.password) {
    toast.warning('请填写账号密码');
    return;
  }
  if (!validateTotp()) return;

  saving.value = true;
  try {
    if (props.account) {
      const payload: Parameters<typeof accountsApi.update>[1] = {
        version: props.account.version,
        email: form.email.trim().toLowerCase(),
        region: form.region.trim().toUpperCase(),
        recoveryEmail: form.recoveryEmail.trim().toLowerCase(),
        status: form.status,
        note: form.note,
        tagIds: form.tagIds,
      };
      if (secretLoaded.value) {
        if (form.password !== originalPassword && form.password) {
          payload.password = form.password;
        }
        if (form.totpSecret.trim() !== originalTotp) {
          payload.totpSecret = form.totpSecret.trim();
        }
      }
      await accountsApi.update(props.account.id, payload);
      toast.success('已保存', '旧记录已归档至变更历史');
    } else {
      await accountsApi.create({
        email: form.email.trim().toLowerCase(),
        password: form.password,
        totpSecret: form.totpSecret.trim(),
        region: form.region.trim().toUpperCase(),
        recoveryEmail: form.recoveryEmail.trim().toLowerCase(),
        status: form.status,
        note: form.note,
        tagIds: form.tagIds,
      });
      toast.success(`已新增账号 ${form.email.trim().toLowerCase()}`);
    }
    emit('saved');
  } catch (err) {
    toast.error('保存失败', err instanceof Error ? err.message : undefined);
  } finally {
    saving.value = false;
  }
}

async function softDelete(): Promise<void> {
  if (!props.account || saving.value) return;
  saving.value = true;
  try {
    await accountsApi.softDelete(props.account.id);
    toast.success('已移入回收站', '可随时在回收站恢复');
    emit('deleted');
  } catch (err) {
    toast.error('删除失败', err instanceof Error ? err.message : undefined);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="drawer">
      <div
        v-if="open"
        class="fixed inset-0 z-[55] flex justify-end bg-black/65 backdrop-blur-sm"
        @click.self="emit('close')"
      >
        <div class="drawer-panel flex h-full w-full max-w-xl flex-col border-l border-white/10 bg-[#13151A] shadow-xl">
          <div class="flex items-center justify-between border-b border-white/8 px-6 py-4">
            <div class="min-w-0">
              <h2 class="truncate text-base font-semibold text-white">
                {{ account ? '编辑账号详情' : '新增 Gmail 账号' }}
              </h2>
              <p v-if="account" class="truncate font-mono text-xs text-zinc-400">
                {{ account.email }} · v{{ account.version }}
              </p>
            </div>
            <button
              type="button"
              class="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
              @click="emit('close')"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <div v-if="account" class="flex gap-1 border-b border-white/8 px-6 pt-2">
            <button
              type="button"
              :class="
                activeTab === 'info'
                  ? 'border-indigo-400 text-white'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              "
              class="border-b-2 px-3 py-2 text-xs font-medium transition"
              @click="activeTab = 'info'"
            >
              账号信息
            </button>
            <button
              type="button"
              :class="
                activeTab === 'history'
                  ? 'border-cyan-400 text-white'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              "
              class="inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition"
              @click="switchToHistory"
            >
              <History class="h-3.5 w-3.5" />
              <span>变更历史快照</span>
            </button>
          </div>

          <form
            v-if="activeTab === 'info'"
            class="flex flex-1 flex-col overflow-hidden"
            @submit.prevent="save"
          >
            <div class="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <div>
                <label class="mb-1.5 block text-xs font-medium text-zinc-300">Gmail 账号 *</label>
                <div class="flex gap-2">
                  <input
                    v-model="form.email"
                    type="email"
                    placeholder="example@gmail.com"
                    class="vault-input font-mono"
                  />
                  <button
                    v-if="form.email"
                    type="button"
                    class="btn-ghost shrink-0 px-3"
                    title="复制邮箱"
                    @click="copy(form.email, '邮箱')"
                  >
                    <Copy class="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div>
                <div class="mb-1.5 flex items-center justify-between">
                  <label class="text-xs font-medium text-zinc-300">密码 *</label>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 text-[11px] text-indigo-400 transition hover:text-indigo-300"
                    @click="
                      form.password = generateStrongPassword();
                      showPassword = true;
                    "
                  >
                    <Dices class="h-3 w-3" /> 生成强密码
                  </button>
                </div>
                <div class="flex gap-2">
                  <div class="relative flex-1">
                    <input
                      v-model="form.password"
                      :type="showPassword ? 'text' : 'password'"
                      :disabled="loadingSecret"
                      :placeholder="loadingSecret ? '正在解密...' : '输入账号密码'"
                      class="vault-input pr-10 font-mono"
                    />
                    <button
                      type="button"
                      class="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 hover:text-white"
                      @click="showPassword = !showPassword"
                    >
                      <EyeOff v-if="showPassword" class="h-4 w-4" />
                      <Eye v-else class="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    class="btn-ghost shrink-0 px-3"
                    title="复制密码"
                    :disabled="!form.password"
                    @click="copy(form.password, '密码', true)"
                  >
                    <Copy class="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div>
                <label class="mb-1.5 block text-xs font-medium text-zinc-300">
                  2FA 密钥（Base32 或 otpauth://）
                </label>
                <div class="flex gap-2">
                  <div class="relative flex-1">
                    <input
                      v-model="form.totpSecret"
                      :type="showTotp ? 'text' : 'password'"
                      :disabled="loadingSecret"
                      :placeholder="loadingSecret ? '正在解密...' : 'ED6H***V4BKR55B2'"
                      class="vault-input pr-10 font-mono"
                      @blur="validateTotp"
                    />
                    <button
                      type="button"
                      class="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 hover:text-white"
                      @click="showTotp = !showTotp"
                    >
                      <EyeOff v-if="showTotp" class="h-4 w-4" />
                      <Eye v-else class="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    class="btn-ghost shrink-0 px-3"
                    title="复制 2FA 密钥"
                    :disabled="!form.totpSecret"
                    @click="copy(form.totpSecret, '2FA 密钥', true)"
                  >
                    <Copy class="h-4 w-4" />
                  </button>
                </div>
                <p v-if="totpError" class="mt-1 text-xs text-rose-400">{{ totpError }}</p>
              </div>

              <div class="grid gap-4 sm:grid-cols-2">
                <div>
                  <label class="mb-1.5 block text-xs font-medium text-zinc-300">地区</label>
                  <input
                    v-model="form.region"
                    type="text"
                    maxlength="32"
                    placeholder="US"
                    class="vault-input font-mono uppercase"
                  />
                  <div class="mt-1.5 flex flex-wrap gap-1">
                    <button
                      v-for="r in REGION_PRESETS"
                      :key="r"
                      type="button"
                      :class="
                        form.region.toUpperCase() === r
                          ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200'
                          : 'border-white/8 bg-white/[0.03] text-zinc-500 hover:text-zinc-200'
                      "
                      class="rounded border px-1.5 py-0.5 font-mono text-[10px] transition"
                      @click="form.region = r"
                    >
                      {{ r }}
                    </button>
                  </div>
                </div>

                <div>
                  <label class="mb-1.5 block text-xs font-medium text-zinc-300">账号状态</label>
                  <div class="grid grid-cols-2 gap-1.5">
                    <button
                      v-for="st in ACCOUNT_STATUSES"
                      :key="st"
                      type="button"
                      :class="
                        form.status === st
                          ? STATUS_META[st].badge
                          : 'border-white/8 bg-white/[0.03] text-zinc-400 hover:text-white'
                      "
                      class="flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium transition"
                      @click="form.status = st"
                    >
                      <span :class="STATUS_META[st].dot" class="h-1.5 w-1.5 rounded-full" />
                      <span>{{ STATUS_META[st].label }}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label class="mb-1.5 block text-xs font-medium text-zinc-300">辅助邮箱（可选）</label>
                <input
                  v-model="form.recoveryEmail"
                  type="email"
                  placeholder="recovery@example.com"
                  class="vault-input font-mono"
                />
              </div>

              <div>
                <div class="mb-2 flex items-center justify-between">
                  <label class="text-xs font-medium text-zinc-300">
                    所属标签（支持多选，自动出现在对应独立视图）
                  </label>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300"
                    @click="openCreateTag()"
                  >
                    <Plus class="h-3 w-3" /> 新建标签
                  </button>
                </div>
                <div v-if="tagsStore.tags.length === 0" class="rounded-xl border border-dashed border-white/10 p-3 text-xs text-zinc-500">
                  暂无标签，点击右上角「新建标签」创建（如 Antigravity）
                </div>
                <div v-else class="flex flex-wrap gap-2">
                  <button
                    v-for="tag in tagsStore.tags"
                    :key="tag.id"
                    type="button"
                    :class="form.tagIds.includes(tag.id) ? 'opacity-100 scale-[1.03]' : 'opacity-35 hover:opacity-75'"
                    class="transition"
                    @click="toggleTag(tag.id)"
                  >
                    <TagBadge :tag="tag" clickable />
                  </button>
                </div>
              </div>

              <div>
                <label class="mb-1.5 block text-xs font-medium text-zinc-300">备注</label>
                <textarea
                  v-model="form.note"
                  rows="4"
                  maxlength="4000"
                  placeholder="记录用途、绑卡情况、登录环境、代理节点等..."
                  class="vault-input resize-y leading-relaxed"
                />
              </div>
            </div>

            <div class="flex items-center justify-between border-t border-white/8 bg-white/[0.02] px-6 py-4">
              <button
                v-if="account"
                type="button"
                class="btn-danger px-3 text-xs"
                :disabled="saving"
                @click="softDelete"
              >
                <Trash2 class="h-3.5 w-3.5" />
                <span>移入回收站</span>
              </button>
              <div v-else />

              <div class="flex gap-2">
                <button type="button" class="btn-ghost" :disabled="saving" @click="emit('close')">
                  取消
                </button>
                <button type="submit" class="btn-primary" :disabled="saving || loadingSecret">
                  <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
                  <Save v-else class="h-4 w-4" />
                  <span>{{ account ? '保存' : '创建账号' }}</span>
                </button>
              </div>
            </div>
          </form>

          <div v-else class="flex-1 space-y-3 overflow-y-auto px-6 py-5">
            <div v-if="loadingHistory" class="flex items-center justify-center py-12 text-xs text-zinc-400">
              <Loader2 class="mr-2 h-4 w-4 animate-spin" /> 加载历史快照...
            </div>
            <div v-else-if="historyList.length === 0" class="py-12 text-center text-xs text-zinc-500">
              暂无变更记录
            </div>
            <div
              v-for="item in historyList"
              :key="item.id"
              class="rounded-xl border border-white/8 bg-white/[0.025] p-3.5"
            >
              <div class="flex items-center justify-between gap-2">
                <div>
                  <p class="text-xs font-semibold text-zinc-100">
                    {{ HISTORY_ACTION_LABELS[item.action] || item.action }}
                  </p>
                  <p class="mt-0.5 font-mono text-[11px] text-zinc-500">
                    {{ formatDateTime(item.createdAt) }}
                  </p>
                </div>
                <button
                  type="button"
                  class="btn-ghost px-2.5 py-1 text-xs"
                  :disabled="revealingId === item.id"
                  @click="revealSnapshot(item.id)"
                >
                  <Loader2 v-if="revealingId === item.id" class="h-3 w-3 animate-spin" />
                  <span>{{ revealedSnapshots[item.id] ? '收起旧值' : '解密旧快照' }}</span>
                </button>
              </div>
              <div v-if="item.changedFields.length" class="mt-2 flex flex-wrap gap-1">
                <span
                  v-for="f in item.changedFields"
                  :key="f"
                  class="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-zinc-300"
                >
                  {{ FIELD_LABELS[f] || f }}
                </span>
              </div>
              <div
                v-if="revealedSnapshots[item.id]"
                class="mt-3 space-y-1.5 rounded-lg border border-indigo-500/25 bg-zinc-950/80 p-3 font-mono text-[11px] text-zinc-300"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="truncate">邮箱：{{ revealedSnapshots[item.id].email }}</span>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="truncate">密码：{{ revealedSnapshots[item.id].password }}</span>
                  <button
                    type="button"
                    class="text-cyan-400 hover:underline"
                    @click="copy(revealedSnapshots[item.id].password, '历史密码', true)"
                  >
                    复制
                  </button>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="truncate">
                    2FA：{{ revealedSnapshots[item.id].totpSecret || '—' }}
                  </span>
                  <button
                    v-if="revealedSnapshots[item.id].totpSecret"
                    type="button"
                    class="text-cyan-400 hover:underline"
                    @click="copy(revealedSnapshots[item.id].totpSecret, '历史 2FA', true)"
                  >
                    复制
                  </button>
                </div>
                <div>地区：{{ revealedSnapshots[item.id].region || '—' }}</div>
                <div v-if="revealedSnapshots[item.id].note" class="whitespace-pre-wrap text-zinc-400">
                  备注：{{ revealedSnapshots[item.id].note }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
