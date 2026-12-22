<script setup lang="ts">
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Copy,
  Layers,
  Plus,
  Radio,
  Trash2,
} from 'lucide-vue-next';
import type { CreatePresetSubmitPayload } from '~/components/CreatePresetModal.vue';
import type { Preset } from '~/types/epg';
import { formatTimestamp as formatUtcOrLocalTimestamp, useHydrated } from '~/utils/format';

definePageMeta({ auth: true });
useHead({ title: 'Channel Presets — EPG Studio' });

const api = useApi();
const { sources, presets, refreshPresets, refreshAll } = useWorkspaceData();
const isHydrated = useHydrated();

const showCreateModal = ref(false);
const creatingPreset = ref(false);
const createModalError = ref<string | null>(null);
const duplicatingId = ref<string | null>(null);
const deletingId = ref<string | null>(null);
const selectedPresetIds = ref<string[]>([]);
const deletingSelected = ref(false);
const nowPlayingPreset = ref<Preset | null>(null);
const feedbackMsg = ref<string | null>(null);
const errorMsg = ref<string | null>(null);

type PresetSortKey = 'name' | 'channels' | 'updated';
type SortDirection = 'asc' | 'desc';

const sortKey = ref<PresetSortKey>('updated');
const sortDirection = ref<SortDirection>('desc');

function toggleSort(key: PresetSortKey) {
  if (sortKey.value === key) {
    sortDirection.value = sortDirection.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortKey.value = key;
    sortDirection.value = key === 'name' ? 'asc' : 'desc';
  }
}

function handleSortKeyChange(event: Event) {
  const next = (event.target as HTMLSelectElement).value as PresetSortKey;
  if (next !== 'name' && next !== 'channels' && next !== 'updated') return;
  sortKey.value = next;
  sortDirection.value = next === 'name' ? 'asc' : 'desc';
}

function getAriaSort(key: PresetSortKey): 'ascending' | 'descending' | 'none' {
  if (sortKey.value !== key) return 'none';
  return sortDirection.value === 'asc' ? 'ascending' : 'descending';
}

const sortedPresets = computed(() => {
  const multiplier = sortDirection.value === 'asc' ? 1 : -1;
  return [...presets.value].sort((a, b) => {
    let diff = 0;
    if (sortKey.value === 'name') {
      diff = a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
    } else if (sortKey.value === 'channels') {
      diff = a.total_channels - b.total_channels;
    } else {
      const timeA = Date.parse(a.updated_at);
      const timeB = Date.parse(b.updated_at);
      diff = (Number.isNaN(timeA) ? 0 : timeA) - (Number.isNaN(timeB) ? 0 : timeB);
    }
    if (diff !== 0) return diff * multiplier;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
  });
});

const selectedPresetIdSet = computed(() => new Set(selectedPresetIds.value));
const selectedCount = computed(() => selectedPresetIds.value.length);
const allPresetsSelected = computed(
  () => presets.value.length > 0 && presets.value.every((p) => selectedPresetIdSet.value.has(p.id)),
);
const somePresetsSelected = computed(
  () => selectedCount.value > 0 && !allPresetsSelected.value,
);

watch(presets, (next) => {
  const validIds = new Set(next.map((p) => p.id));
  selectedPresetIds.value = selectedPresetIds.value.filter((id) => validIds.has(id));
});

function isPresetSelected(id: string): boolean {
  return selectedPresetIdSet.value.has(id);
}

function togglePresetSelection(id: string) {
  if (selectedPresetIdSet.value.has(id)) {
    selectedPresetIds.value = selectedPresetIds.value.filter((item) => item !== id);
  } else {
    selectedPresetIds.value = [...selectedPresetIds.value, id];
  }
}

function handleBulkSelect(selectAll: boolean) {
  selectedPresetIds.value = selectAll ? presets.value.map((p) => p.id) : [];
}

async function handleDeleteSelected() {
  if (selectedPresetIds.value.length === 0 || deletingSelected.value) return;
  deletingSelected.value = true;
  errorMsg.value = null;
  feedbackMsg.value = null;
  const idsToDelete = [...selectedPresetIds.value];
  const deleteSet = new Set(idsToDelete);
  const previousPresets = presets.value;
  try {
    const res = await api.deletePresets(idsToDelete);
    presets.value = presets.value.filter((p) => !deleteSet.has(p.id));
    selectedPresetIds.value = [];
    feedbackMsg.value = `Deleted ${res.deleted} selected ${res.deleted === 1 ? 'preset' : 'presets'}.`;
    void refreshPresets().catch(() => {});
  } catch (err) {
    presets.value = previousPresets;
    errorMsg.value = err instanceof Error ? err.message : 'Failed to delete selected presets.';
  } finally {
    deletingSelected.value = false;
  }
}

function formatTimestamp(iso: string): string {
  return formatUtcOrLocalTimestamp(iso, isHydrated.value);
}

function openCreateModal() {
  createModalError.value = null;
  showCreateModal.value = true;
}

async function handleCreatePreset(payload: CreatePresetSubmitPayload) {
  creatingPreset.value = true;
  createModalError.value = null;
  errorMsg.value = null;
  try {
    const created = await api.createPreset(payload);
    showCreateModal.value = false;
    await refreshAll();
    await navigateTo(`/presets/${created.slug}`);
  } catch (err) {
    createModalError.value = err instanceof Error ? err.message : 'Failed to create preset.';
  } finally {
    creatingPreset.value = false;
  }
}

async function handleDuplicatePreset(preset: Preset) {
  if (duplicatingId.value) return;
  duplicatingId.value = preset.id;
  errorMsg.value = null;
  try {
    const duplicated = await api.duplicatePreset(preset.id);
    await refreshPresets();
    await navigateTo(`/presets/${duplicated.slug}`);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to duplicate preset.';
  } finally {
    duplicatingId.value = null;
  }
}

async function handleDeletePreset(preset: Preset) {
  if (deletingId.value || deletingSelected.value) return;
  deletingId.value = preset.id;
  errorMsg.value = null;
  feedbackMsg.value = null;
  const previousPresets = presets.value;
  const previousSelected = selectedPresetIds.value;
  presets.value = presets.value.filter((p) => p.id !== preset.id);
  selectedPresetIds.value = selectedPresetIds.value.filter((id) => id !== preset.id);
  try {
    await api.deletePreset(preset.id);
    void refreshPresets().catch(() => {});
  } catch (err) {
    presets.value = previousPresets;
    selectedPresetIds.value = previousSelected;
    errorMsg.value = err instanceof Error ? err.message : 'Failed to delete preset.';
  } finally {
    deletingId.value = null;
  }
}
</script>

<template>
  <div class="space-y-5">
    <!-- Header Bar -->
    <section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">Channel Presets</h2>
        <p class="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          Prepare reusable channel groups (such as UK Movies, UK Documentaries, or FR Movies) with
          ordered source fallbacks, then invoke them across Projects under custom channel IDs.
        </p>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
        @click="openCreateModal"
      >
        <Plus class="w-4 h-4" />
        <span>New Preset</span>
      </button>
    </section>

    <div
      v-if="errorMsg"
      class="p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 text-sm text-red-800 dark:text-red-200"
    >
      {{ errorMsg }}
    </div>
    <div
      v-if="feedbackMsg"
      class="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-sm text-emerald-900 dark:text-emerald-200"
    >
      {{ feedbackMsg }}
    </div>

    <!-- Empty State -->
    <div
      v-if="presets.length === 0"
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-6 py-12 text-center"
    >
      <Layers class="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
      <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Create a reusable channel preset</h3>
      <p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
        Define ordered fallback sources for a group of channels once (e.g. UK Movies or FR Movies),
        then combine and remap them in one or more Projects.
      </p>
      <div class="mt-4 flex items-center justify-center gap-3">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
          @click="openCreateModal"
        >
          <Plus class="w-4 h-4" />
          <span>Create First Preset</span>
        </button>
        <NuxtLink
          v-if="sources.length === 0"
          to="/sources"
          class="inline-flex items-center px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
        >
          Import EPG Sources First
        </NuxtLink>
      </div>
    </div>

    <!-- Presets Table -->
    <section
      v-else
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      <!-- Bulk Selection Toolbar -->
      <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-3">
        <div class="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          <template v-if="selectedCount > 0">
            {{ selectedCount }} selected ·
          </template>
          {{ presets.length }} {{ presets.length === 1 ? 'preset' : 'presets' }}
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <div class="inline-flex items-center gap-1.5">
            <label
              for="preset-sort-select"
              class="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
            >
              Sort by
            </label>
            <select
              id="preset-sort-select"
              :value="sortKey"
              class="px-2 py-1 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
              @change="handleSortKeyChange"
            >
              <option value="name">Name</option>
              <option value="channels">Channels</option>
              <option value="updated">Updated</option>
            </select>
            <button
              type="button"
              class="inline-flex items-center justify-center p-1 text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70"
              :title="sortDirection === 'asc' ? 'Sort ascending (click for descending)' : 'Sort descending (click for ascending)'"
              :aria-label="sortDirection === 'asc' ? 'Sort ascending' : 'Sort descending'"
              @click="sortDirection = sortDirection === 'asc' ? 'desc' : 'asc'"
            >
              <ArrowUp v-if="sortDirection === 'asc'" class="w-3.5 h-3.5" />
              <ArrowDown v-else class="w-3.5 h-3.5" />
            </button>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              :disabled="allPresetsSelected || deletingSelected"
              class="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 whitespace-nowrap disabled:opacity-50"
              @click="handleBulkSelect(true)"
            >
              Select All
            </button>
            <button
              type="button"
              :disabled="selectedCount === 0 || deletingSelected"
              class="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 whitespace-nowrap disabled:opacity-50"
              @click="handleBulkSelect(false)"
            >
              Deselect All
            </button>
            <button
              type="button"
              :disabled="selectedCount === 0 || deletingSelected"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-red-600 dark:text-red-400 bg-white dark:bg-slate-800 border border-red-200 dark:border-red-800/70 rounded hover:bg-red-50 dark:hover:bg-red-950/50 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
              @click="handleDeleteSelected"
            >
              <Trash2 class="w-3.5 h-3.5" />
              <span>
                {{
                  deletingSelected
                    ? 'Deleting...'
                    : selectedCount > 0
                      ? `Delete Selected (${selectedCount})`
                      : 'Delete Selected'
                }}
              </span>
            </button>
          </div>
        </div>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-400">
              <th class="py-2.5 px-4 w-20">
                <label class="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    :checked="allPresetsSelected"
                    :indeterminate="somePresetsSelected"
                    aria-label="Select all presets"
                    class="w-4 h-4 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-blue-600 focus:ring-blue-600"
                    @change="handleBulkSelect(!allPresetsSelected)"
                  />
                  <span>Select</span>
                </label>
              </th>
              <th class="py-2.5 px-5" :aria-sort="getAriaSort('name')">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                  @click="toggleSort('name')"
                >
                  <span>Preset Name</span>
                  <ArrowUp v-if="sortKey === 'name' && sortDirection === 'asc'" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <ArrowDown v-else-if="sortKey === 'name' && sortDirection === 'desc'" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <ArrowUpDown v-else class="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                </button>
              </th>
              <th class="py-2.5 px-4 text-right" :aria-sort="getAriaSort('channels')">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 ml-auto hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                  @click="toggleSort('channels')"
                >
                  <span>Channels</span>
                  <ArrowUp v-if="sortKey === 'channels' && sortDirection === 'asc'" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <ArrowDown v-else-if="sortKey === 'channels' && sortDirection === 'desc'" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <ArrowUpDown v-else class="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                </button>
              </th>
              <th class="py-2.5 px-4" :aria-sort="getAriaSort('updated')">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                  @click="toggleSort('updated')"
                >
                  <span>Updated</span>
                  <ArrowUp v-if="sortKey === 'updated' && sortDirection === 'asc'" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <ArrowDown v-else-if="sortKey === 'updated' && sortDirection === 'desc'" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <ArrowUpDown v-else class="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                </button>
              </th>
              <th class="py-2.5 px-5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            <tr
              v-for="preset in sortedPresets"
              :key="preset.id"
              class="transition-colors"
              :class="
                isPresetSelected(preset.id)
                  ? 'bg-blue-50/50 dark:bg-blue-950/25'
                  : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
              "
            >
              <td class="py-3.5 px-4">
                <input
                  type="checkbox"
                  :checked="isPresetSelected(preset.id)"
                  :aria-label="`Select ${preset.name}`"
                  class="w-4 h-4 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-blue-600 focus:ring-blue-600 cursor-pointer"
                  @change="togglePresetSelection(preset.id)"
                />
              </td>
              <td class="py-3.5 px-5">
                <NuxtLink
                  :to="`/presets/${preset.slug}`"
                  class="font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  {{ preset.name }}
                </NuxtLink>
                <p
                  v-if="preset.description"
                  class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1"
                >
                  {{ preset.description }}
                </p>
              </td>
              <td class="py-3.5 px-4 text-right font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums">
                {{ preset.total_channels }}
              </td>
              <td class="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                {{ formatTimestamp(preset.updated_at) }}
              </td>
              <td class="py-3.5 px-5 text-right whitespace-nowrap">
                <div class="inline-flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
                    title="Preview what is currently playing"
                    @click="nowPlayingPreset = preset"
                  >
                    <Radio class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Now Playing</span>
                  </button>
                  <NuxtLink
                    :to="`/presets/${preset.slug}`"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors"
                  >
                    <span>Configure</span>
                    <ArrowRight class="w-3.5 h-3.5" />
                  </NuxtLink>
                  <button
                    type="button"
                    :disabled="duplicatingId === preset.id || deletingSelected"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors disabled:opacity-50"
                    title="Duplicate preset"
                    @click="handleDuplicatePreset(preset)"
                  >
                    <Copy class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>{{ duplicatingId === preset.id ? 'Copying...' : 'Duplicate' }}</span>
                  </button>
                  <button
                    type="button"
                    :disabled="deletingId === preset.id || deletingSelected"
                    class="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-red-50 dark:hover:bg-red-950/50 hover:border-red-200 dark:hover:border-red-800/70 transition-colors disabled:opacity-50"
                    title="Delete preset"
                    @click="handleDeletePreset(preset)"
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

    <CreatePresetModal
      :open="showCreateModal"
      :creating="creatingPreset"
      :error="createModalError"
      @close="showCreateModal = false"
      @submit="handleCreatePreset"
    />

    <PresetNowPlayingModal
      :open="nowPlayingPreset !== null"
      :preset="nowPlayingPreset"
      @close="nowPlayingPreset = null"
    />
  </div>
</template>
