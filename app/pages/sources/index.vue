<script setup lang="ts">
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FileCode2,
  FolderSearch,
  KeyRound,
  Link2,
  ListFilter,
  Loader2,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
  Webhook,
} from 'lucide-vue-next';
import type { ProgrammeFilterMatchMode, Source } from '~/types/epg';
import { formatNumber, formatTimestamp as formatUtcOrLocalTimestamp, useHydrated } from '~/utils/format';

definePageMeta({ auth: true });
useHead({ title: 'Sources — EPG Studio' });

const api = useApi();
const { sources, loadingSources, refreshAll } = useWorkspaceData();
const isHydrated = useHydrated();

const urlInput = ref('');
const nameInput = ref('');
const programmeFilterInput = ref('');
const programmeFilterMatchMode = ref<ProgrammeFilterMatchMode>('contains');
const programmeFilterCaseSensitive = ref(false);
const submitting = ref(false);
const refreshingId = ref<string | null>(null);
const refreshingAll = ref(false);
const refreshAllProgress = ref<{ done: number; total: number } | null>(null);
const deletingId = ref<string | null>(null);
const errorMsg = ref<string | null>(null);
const successMsg = ref<string | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const editingFilterSource = ref<Source | null>(null);

const webhookLoading = ref(false);
const webhookBusy = ref(false);
const webhookStatus = ref<{
  configured: boolean;
  endpointPath: string;
  tokenPrefix: string | null;
  createdAt: string | null;
  lastUsedAt: string | null;
}>({
  configured: false,
  endpointPath: '/api/sources/refresh-all',
  tokenPrefix: null,
  createdAt: null,
  lastUsedAt: null,
});
const freshWebhookToken = ref<string | null>(null);
const webhookError = ref<string | null>(null);
const copiedField = ref<'url' | 'token' | 'curl' | null>(null);
const webhookOrigin = ref('');

const webhookFullUrl = computed(() =>
  webhookOrigin.value
    ? `${webhookOrigin.value}${webhookStatus.value.endpointPath}`
    : webhookStatus.value.endpointPath,
);

const webhookCurlExample = computed(() => {
  const tokenPlaceholder = freshWebhookToken.value || '<YOUR_WEBHOOK_TOKEN>';
  return `curl -X POST "${webhookFullUrl.value}" -H "Authorization: Bearer ${tokenPlaceholder}"`;
});

const refreshableSources = computed(() =>
  sources.value.filter((s) => !s.url.startsWith('manual://')),
);
const isAnyRefreshing = computed(() => refreshingAll.value || refreshingId.value !== null);

async function loadWebhookStatus() {
  webhookLoading.value = true;
  webhookError.value = null;
  try {
    webhookStatus.value = await api.getSourceWebhook();
  } catch (err) {
    webhookError.value = err instanceof Error ? err.message : 'Failed to load webhook status.';
  } finally {
    webhookLoading.value = false;
  }
}

async function handleGenerateWebhookToken() {
  if (webhookBusy.value) return;
  webhookBusy.value = true;
  webhookError.value = null;
  copiedField.value = null;
  try {
    const res = await api.rotateSourceWebhook();
    webhookStatus.value = {
      configured: res.configured,
      endpointPath: res.endpointPath,
      tokenPrefix: res.tokenPrefix,
      createdAt: res.createdAt,
      lastUsedAt: res.lastUsedAt,
    };
    freshWebhookToken.value = res.token;
  } catch (err) {
    webhookError.value = err instanceof Error ? err.message : 'Failed to generate webhook token.';
  } finally {
    webhookBusy.value = false;
  }
}

async function handleRevokeWebhookToken() {
  if (webhookBusy.value) return;
  webhookBusy.value = true;
  webhookError.value = null;
  copiedField.value = null;
  try {
    await api.revokeSourceWebhook();
    freshWebhookToken.value = null;
    webhookStatus.value = {
      configured: false,
      endpointPath: webhookStatus.value.endpointPath,
      tokenPrefix: null,
      createdAt: null,
      lastUsedAt: null,
    };
  } catch (err) {
    webhookError.value = err instanceof Error ? err.message : 'Failed to revoke webhook token.';
  } finally {
    webhookBusy.value = false;
  }
}

async function copyWebhookValue(value: string, field: 'url' | 'token' | 'curl') {
  try {
    await navigator.clipboard.writeText(value);
    copiedField.value = field;
    setTimeout(() => {
      if (copiedField.value === field) copiedField.value = null;
    }, 1800);
  } catch {
    webhookError.value = 'Could not copy to clipboard. Copy the value manually.';
  }
}

onMounted(() => {
  webhookOrigin.value = window.location.origin;
  void loadWebhookStatus();
});

function formatFilterRuleLabel(source: Source): string {
  const modeMap: Record<ProgrammeFilterMatchMode, string> = {
    contains: 'contains',
    starts_with: 'starts with',
    ends_with: 'ends with',
    exact: 'exact match',
  };
  const modeLabel = modeMap[source.programme_filter_match_mode ?? 'contains'] ?? 'contains';
  const casingLabel = source.programme_filter_case_sensitive ? ', case-sensitive' : '';
  return `Excludes (${modeLabel}${casingLabel}): "${source.programme_filter}"`;
}

function formatTimestamp(iso: string | null): string {
  return formatUtcOrLocalTimestamp(iso, isHydrated.value);
}

async function handleAddSource() {
  errorMsg.value = null;
  successMsg.value = null;
  const trimmedUrl = urlInput.value.trim();
  if (!trimmedUrl) {
    errorMsg.value = 'Enter an XMLTV source URL (.xml or .xml.gz).';
    return;
  }

  submitting.value = true;
  try {
    const filterVal = programmeFilterInput.value.trim() || undefined;
    const source = await api.addSource(
      trimmedUrl,
      nameInput.value.trim() || undefined,
      filterVal,
      filterVal
        ? {
            matchMode: programmeFilterMatchMode.value,
            caseSensitive: programmeFilterCaseSensitive.value,
          }
        : undefined,
    );
    urlInput.value = '';
    nameInput.value = '';
    programmeFilterInput.value = '';
    programmeFilterMatchMode.value = 'contains';
    programmeFilterCaseSensitive.value = false;
    const filteredNote =
      (source.excludedProgrammesCount ?? 0) > 0
        ? `; filtered out ${formatNumber(source.excludedProgrammesCount ?? 0)} programmes`
        : '';
    successMsg.value = `Parsed "${source.name}" into SQLite (${formatNumber(source.channel_count)} channels, ${formatNumber(source.programme_count)} programmes${filteredNote}).`;
    await refreshAll();
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to fetch and parse source.';
  } finally {
    submitting.value = false;
  }
}

async function handleRefresh(source: Source) {
  if (isAnyRefreshing.value) return;
  errorMsg.value = null;
  successMsg.value = null;
  refreshingId.value = source.id;
  try {
    const updated = await api.refreshSource(source.id);
    const filteredNote =
      (updated.excludedProgrammesCount ?? 0) > 0
        ? `; filtered out ${formatNumber(updated.excludedProgrammesCount ?? 0)} programmes`
        : '';
    successMsg.value = `Refreshed "${updated.name}" (${formatNumber(updated.channel_count)} channels, ${formatNumber(updated.programme_count)} programmes${filteredNote}).`;
    await refreshAll();
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to refresh source.';
    await refreshAll();
  } finally {
    refreshingId.value = null;
  }
}

async function handleRefreshAll() {
  const targets = [...refreshableSources.value];
  if (targets.length === 0 || isAnyRefreshing.value) return;

  errorMsg.value = null;
  successMsg.value = null;
  refreshingAll.value = true;
  refreshAllProgress.value = { done: 0, total: targets.length };

  let succeeded = 0;
  let totalFiltered = 0;
  const failures: string[] = [];

  try {
    for (const source of targets) {
      refreshingId.value = source.id;
      try {
        const updated = await api.refreshSource(source.id);
        succeeded++;
        totalFiltered += updated.excludedProgrammesCount ?? 0;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Refresh failed';
        failures.push(`${source.name}: ${msg}`);
      } finally {
        refreshAllProgress.value = {
          done: (refreshAllProgress.value?.done ?? 0) + 1,
          total: targets.length,
        };
      }
    }

    await refreshAll();

    if (succeeded > 0) {
      const filteredNote =
        totalFiltered > 0 ? ` (filtered out ${formatNumber(totalFiltered)} programmes)` : '';
      successMsg.value = `Refreshed ${succeeded} of ${targets.length} ${targets.length === 1 ? 'source' : 'sources'}${filteredNote}.`;
    }

    if (failures.length > 0) {
      const preview = failures.slice(0, 3).join('; ');
      const extra = failures.length > 3 ? ` (+${failures.length - 3} more)` : '';
      errorMsg.value = `Failed to refresh ${failures.length} ${failures.length === 1 ? 'source' : 'sources'}: ${preview}${extra}.`;
    }
  } finally {
    refreshingId.value = null;
    refreshingAll.value = false;
    refreshAllProgress.value = null;
  }
}

async function handleDelete(source: Source) {
  errorMsg.value = null;
  successMsg.value = null;
  deletingId.value = source.id;
  try {
    await api.deleteSource(source.id);
    successMsg.value = `Removed "${source.name}" from SQLite.`;
    await refreshAll();
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to delete source.';
  } finally {
    deletingId.value = null;
  }
}

function triggerFileUpload() {
  fileInputRef.value?.click();
}

async function handleFileSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  errorMsg.value = null;
  successMsg.value = null;
  submitting.value = true;

  try {
    const text = await file.text();
    const baseName = file.name.replace(/\.xml$/i, '') || 'Uploaded XMLTV';
    const filterVal = programmeFilterInput.value.trim() || undefined;
    const source = await api.importXml(
      baseName,
      text,
      filterVal,
      filterVal
        ? {
            matchMode: programmeFilterMatchMode.value,
            caseSensitive: programmeFilterCaseSensitive.value,
          }
        : undefined,
    );
    programmeFilterInput.value = '';
    programmeFilterMatchMode.value = 'contains';
    programmeFilterCaseSensitive.value = false;
    const filteredNote =
      (source.excludedProgrammesCount ?? 0) > 0
        ? `; filtered out ${formatNumber(source.excludedProgrammesCount ?? 0)} programmes`
        : '';
    successMsg.value = `Imported "${source.name}" (${formatNumber(source.channel_count)} channels, ${formatNumber(source.programme_count)} programmes${filteredNote}).`;
    await refreshAll();
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to parse uploaded XML file.';
  } finally {
    submitting.value = false;
    input.value = '';
  }
}

function openEditFilterModal(source: Source) {
  editingFilterSource.value = source;
}

async function handleFilterSaved(updated: Source & { excludedProgrammesCount?: number }) {
  editingFilterSource.value = null;
  errorMsg.value = null;
  const prunedCount = updated.excludedProgrammesCount ?? 0;
  if (updated.programme_filter) {
    const prunedNote =
      prunedCount > 0
        ? ` Removed ${formatNumber(prunedCount)} matching ${prunedCount === 1 ? 'programme' : 'programmes'}.`
        : '';
    successMsg.value = `Updated filter for "${updated.name}" to "${updated.programme_filter}".${prunedNote}`;
  } else {
    successMsg.value = `Cleared programme filter for "${updated.name}".`;
  }
  await refreshAll();
}
</script>

<template>
  <div class="space-y-6">
    <!-- Ingestion Bar -->
    <section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
      <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-4">
        <div>
          <h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">Import EPG Source URL</h2>
          <p class="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Fetch any public <span class="font-mono text-xs text-slate-700 dark:text-slate-300">.xml</span> or
            <span class="font-mono text-xs text-slate-700 dark:text-slate-300">.xml.gz</span> XMLTV feed and store its
            channels and programmes in SQLite.
          </p>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <input
            ref="fileInputRef"
            type="file"
            accept=".xml,text/xml,application/xml"
            class="hidden"
            @change="handleFileSelected"
          />
          <button
            type="button"
            :disabled="submitting"
            class="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            @click="triggerFileUpload"
          >
            <Upload class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>Upload Local .xml</span>
          </button>
        </div>
      </div>

      <form class="grid grid-cols-1 md:grid-cols-12 gap-3" @submit.prevent="handleAddSource">
        <div class="md:col-span-7">
          <label for="epg-url" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Source XMLTV URL
          </label>
          <div class="relative">
            <Link2 class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="epg-url"
              v-model="urlInput"
              type="url"
              required
              placeholder="https://example.org/epg/guide.xml.gz"
              class="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
            />
          </div>
        </div>

        <div class="md:col-span-5">
          <label for="epg-name" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Source Label (Optional)
          </label>
          <input
            id="epg-name"
            v-model="nameInput"
            type="text"
            placeholder="e.g. UK Freeview Guide"
            class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
          />
        </div>

        <div class="md:col-span-5">
          <label for="epg-programme-filter" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Filter Out Programmes (Optional)
          </label>
          <div class="relative">
            <ListFilter class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="epg-programme-filter"
              v-model="programmeFilterInput"
              type="text"
              maxlength="200"
              placeholder="e.g. Placeholder, Teleshopping, No EPG Info"
              class="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
            />
          </div>
        </div>

        <div class="md:col-span-3">
          <label for="epg-programme-match-mode" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Match Type
          </label>
          <select
            id="epg-programme-match-mode"
            v-model="programmeFilterMatchMode"
            class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
          >
            <option value="contains">Contains</option>
            <option value="starts_with">Starts with</option>
            <option value="ends_with">Ends with</option>
            <option value="exact">Exact match</option>
          </select>
        </div>

        <div class="md:col-span-2">
          <label for="epg-programme-case-sensitive" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Casing
          </label>
          <select
            id="epg-programme-case-sensitive"
            v-model="programmeFilterCaseSensitive"
            class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
          >
            <option :value="false">Case insensitive</option>
            <option :value="true">Case sensitive</option>
          </select>
        </div>

        <div class="md:col-span-2 flex items-end">
          <button
            type="submit"
            :disabled="submitting"
            class="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
            <span>{{ submitting ? 'Parsing...' : 'Fetch & Parse' }}</span>
          </button>
        </div>

        <p class="md:col-span-12 text-[11px] text-slate-500 dark:text-slate-400 -mt-1">
          Excludes any programme matching this text in its title or description. Applies to URL fetch, local .xml upload, and source refreshes.
        </p>
      </form>

      <div
        v-if="errorMsg"
        class="mt-3 flex items-start gap-2.5 p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 text-sm text-red-800 dark:text-red-200"
      >
        <AlertCircle class="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
        <span>{{ errorMsg }}</span>
      </div>

      <div
        v-if="successMsg"
        class="mt-3 flex items-center justify-between gap-3 p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-sm text-emerald-900 dark:text-emerald-200"
      >
        <div class="flex items-center gap-2.5">
          <CheckCircle2 class="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{{ successMsg }}</span>
        </div>
        <NuxtLink
          to="/presets"
          class="text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:underline whitespace-nowrap shrink-0"
        >
          Configure Presets
        </NuxtLink>
      </div>
    </section>

    <!-- Sources Table -->
    <section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
      <div class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
        <div>
          <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Parsed SQLite Sources</h3>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {{ sources.length }} {{ sources.length === 1 ? 'source' : 'sources' }} stored locally
          </p>
        </div>

        <button
          v-if="sources.length > 0"
          type="button"
          :disabled="refreshableSources.length === 0 || isAnyRefreshing"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
          :title="
            refreshableSources.length === 0
              ? 'No remote URL sources to refresh'
              : 'Re-fetch and re-parse all remote URL sources'
          "
          @click="handleRefreshAll"
        >
          <RefreshCw
            class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400"
            :class="{ 'animate-spin': refreshingAll }"
          />
          <span v-if="refreshingAll && refreshAllProgress">
            Refreshing {{ refreshAllProgress.done }}/{{ refreshAllProgress.total }}...
          </span>
          <span v-else>Refresh All</span>
        </button>
      </div>

      <div v-if="loadingSources && sources.length === 0" class="p-6 space-y-3">
        <div class="h-10 bg-slate-100 dark:bg-slate-800 rounded animate-pulse"></div>
        <div class="h-10 bg-slate-100 dark:bg-slate-800 rounded animate-pulse"></div>
      </div>

      <div v-else-if="sources.length === 0" class="px-6 py-12 text-center">
        <FileCode2 class="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h4 class="text-sm font-semibold text-slate-900 dark:text-slate-100">No EPG sources parsed yet</h4>
        <p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
          Paste a remote XMLTV URL above or upload a local <span class="font-mono text-xs">.xml</span>
          file to begin building channel presets.
        </p>
      </div>

      <div v-else class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-400">
              <th class="py-2.5 px-4">Source Name</th>
              <th class="py-2.5 px-4">Feed URL</th>
              <th class="py-2.5 px-4 text-right">Channels</th>
              <th class="py-2.5 px-4 text-right">Programmes</th>
              <th class="py-2.5 px-4">Last Parsed</th>
              <th class="py-2.5 px-4">Status</th>
              <th class="py-2.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            <tr
              v-for="source in sources"
              :key="source.id"
              class="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
            >
              <td class="py-3 px-4">
                <div class="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                  {{ source.name }}
                </div>
                <button
                  v-if="source.programme_filter"
                  type="button"
                  class="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 truncate max-w-[260px]"
                  :title="formatFilterRuleLabel(source)"
                  @click="openEditFilterModal(source)"
                >
                  <span class="truncate">{{ formatFilterRuleLabel(source) }}</span>
                  <Pencil class="w-3 h-3 shrink-0" />
                </button>
              </td>
              <td class="py-3 px-4 max-w-[260px]">
                <div
                  class="font-mono text-xs text-slate-500 dark:text-slate-400 truncate"
                  :title="source.url"
                >
                  {{ source.url }}
                </div>
              </td>
              <td class="py-3 px-4 text-right font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums">
                {{ formatNumber(source.channel_count) }}
              </td>
              <td class="py-3 px-4 text-right font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums">
                {{ formatNumber(source.programme_count) }}
              </td>
              <td class="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                {{ formatTimestamp(source.last_fetched_at) }}
              </td>
              <td class="py-3 px-4 whitespace-nowrap">
                <span
                  v-if="source.status === 'ready'"
                  class="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400"
                >
                  <CheckCircle2 class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Ready</span>
                </span>
                <span
                  v-else-if="source.status === 'error'"
                  class="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400"
                  :title="source.error_message || 'Parse error'"
                >
                  <AlertCircle class="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                  <span>Error</span>
                </span>
                <span
                  v-else
                  class="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400"
                >
                  <Loader2 class="w-3.5 h-3.5 animate-spin text-amber-600 dark:text-amber-400" />
                  <span>Fetching</span>
                </span>
              </td>
              <td class="py-3 px-4 text-right whitespace-nowrap">
                <div class="inline-flex items-center justify-end gap-1.5">
                  <NuxtLink
                    :to="`/explorer?sourceId=${source.id}`"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
                  >
                    <FolderSearch class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>Explore</span>
                  </NuxtLink>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
                    title="Edit Filter Out Programmes Containing"
                    @click="openEditFilterModal(source)"
                  >
                    <ListFilter class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>Edit Filter</span>
                  </button>
                  <button
                    v-if="!source.url.startsWith('manual://')"
                    type="button"
                    :disabled="isAnyRefreshing"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors disabled:opacity-50"
                    title="Re-fetch and re-parse from URL"
                    @click="handleRefresh(source)"
                  >
                    <RefreshCw
                      class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400"
                      :class="{ 'animate-spin': refreshingId === source.id }"
                    />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    :disabled="deletingId === source.id || isAnyRefreshing"
                    class="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-red-50 dark:hover:bg-red-950/50 hover:border-red-200 dark:hover:border-red-800/70 transition-colors disabled:opacity-50"
                    title="Delete source from SQLite"
                    @click="handleDelete(source)"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Server-Side Webhook Refresh -->
    <section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
      <div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <Webhook class="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <h2 class="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Webhook Refresh
            </h2>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Trigger a server-side refresh for all remote sources in your account using a private bearer token.
          </p>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            :disabled="webhookBusy || webhookLoading"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50 whitespace-nowrap"
            @click="handleGenerateWebhookToken"
          >
            <KeyRound class="w-3.5 h-3.5" />
            <span>
              {{
                webhookBusy
                  ? 'Saving...'
                  : webhookStatus.configured
                    ? 'Rotate Token'
                    : 'Generate Token'
              }}
            </span>
          </button>
          <button
            v-if="webhookStatus.configured"
            type="button"
            :disabled="webhookBusy || webhookLoading"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 bg-white dark:bg-slate-800 border border-red-200 dark:border-red-800/70 rounded-md hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors disabled:opacity-50 whitespace-nowrap"
            @click="handleRevokeWebhookToken"
          >
            <Trash2 class="w-3.5 h-3.5" />
            <span>Revoke</span>
          </button>
        </div>
      </div>

      <div class="p-5 space-y-4">
        <div
          v-if="webhookError"
          class="p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 text-xs text-red-800 dark:text-red-200"
        >
          {{ webhookError }}
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
          <div class="flex items-center gap-2">
            <span class="font-medium text-slate-700 dark:text-slate-300">Status:</span>
            <span v-if="webhookLoading">Checking...</span>
            <span v-else-if="webhookStatus.configured" class="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
              <CheckCircle2 class="w-3.5 h-3.5" />
              <span>Active</span>
              <span class="font-mono text-slate-600 dark:text-slate-300 font-normal">
                ({{ webhookStatus.tokenPrefix }}••••)
              </span>
            </span>
            <span v-else class="text-slate-500 dark:text-slate-400">Not configured</span>
          </div>

          <div v-if="webhookStatus.configured" class="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Last used: {{ webhookStatus.lastUsedAt ? formatTimestamp(webhookStatus.lastUsedAt) : 'Never' }}
          </div>
        </div>

        <!-- One-time freshly generated token -->
        <div
          v-if="freshWebhookToken"
          class="p-3.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2"
        >
          <p class="text-xs font-medium text-amber-900 dark:text-amber-200">
            Copy this token now — it is stored as a secure hash and will not be shown again.
          </p>
          <div class="flex items-center gap-2">
            <code class="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-amber-200 dark:border-amber-800/70 rounded text-slate-900 dark:text-slate-100 overflow-x-auto whitespace-nowrap">
              {{ freshWebhookToken }}
            </code>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 shrink-0"
              @click="copyWebhookValue(freshWebhookToken, 'token')"
            >
              <Check v-if="copiedField === 'token'" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <Copy v-else class="w-3.5 h-3.5" />
              <span>{{ copiedField === 'token' ? 'Copied' : 'Copy' }}</span>
            </button>
          </div>
        </div>

        <!-- Endpoint & example cURL -->
        <div class="space-y-2">
          <div class="text-xs font-medium text-slate-700 dark:text-slate-300">Endpoint</div>
          <div class="flex items-center gap-2">
            <code class="flex-1 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-nowrap">
              POST {{ webhookFullUrl }}
            </code>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 shrink-0"
              @click="copyWebhookValue(webhookFullUrl, 'url')"
            >
              <Check v-if="copiedField === 'url'" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <Copy v-else class="w-3.5 h-3.5" />
              <span>{{ copiedField === 'url' ? 'Copied' : 'Copy URL' }}</span>
            </button>
          </div>
        </div>

        <div class="space-y-2">
          <div class="text-xs font-medium text-slate-700 dark:text-slate-300">Example request</div>
          <div class="flex items-center gap-2">
            <code class="flex-1 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-700 dark:text-slate-300 overflow-x-auto whitespace-nowrap">
              {{ webhookCurlExample }}
            </code>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 shrink-0"
              @click="copyWebhookValue(webhookCurlExample, 'curl')"
            >
              <Check v-if="copiedField === 'curl'" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <Copy v-else class="w-3.5 h-3.5" />
              <span>{{ copiedField === 'curl' ? 'Copied' : 'Copy' }}</span>
            </button>
          </div>
        </div>
      </div>
    </section>

    <EditSourceFilterModal
      :open="Boolean(editingFilterSource)"
      :source="editingFilterSource"
      @close="editingFilterSource = null"
      @saved="handleFilterSaved"
    />
  </div>
</template>
