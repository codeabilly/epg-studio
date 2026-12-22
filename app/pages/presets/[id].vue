<script setup lang="ts">
import {
  ArrowDown,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUp,
  Copy,
  Layers,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-vue-next';
import type { CreatePresetSubmitPayload } from '~/components/CreatePresetModal.vue';
import type { Channel, Preset, PresetChannel, UpdatePresetXmlResult } from '~/types/epg';
import { formatNumber, formatProgrammeTimeRange, useHydrated } from '~/utils/format';

definePageMeta({ auth: true });

const api = useApi();
const route = useRoute();
const { sources, presets, refreshPresets, refreshAll } = useWorkspaceData();
const isHydrated = useHydrated();

const presetId = computed(() => {
  const raw = route.params.id;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
});

const { data: initialPresetData } = await useAsyncData(
  () => `preset-detail-${presetId.value ?? 'missing'}`,
  async () => {
    const id = presetId.value;
    const allChannelsPromise = api.getChannels(null, undefined, { includeNowPlaying: true });
    if (!id) {
      const allChannels = await allChannelsPromise.catch(() => [] as Channel[]);
      return {
        preset: null as Preset | null,
        channels: [] as PresetChannel[],
        allSourceChannels: allChannels,
        notFound: true,
        error: null as string | null,
      };
    }
    try {
      const [detail, allChannels] = await Promise.all([
        api.getPresetChannels(id),
        allChannelsPromise,
      ]);
      return {
        preset: detail.preset,
        channels: detail.channels,
        allSourceChannels: allChannels,
        notFound: false,
        error: null as string | null,
      };
    } catch (err) {
      const allChannels = await allChannelsPromise.catch(() => [] as Channel[]);
      return {
        preset: null as Preset | null,
        channels: [] as PresetChannel[],
        allSourceChannels: allChannels,
        notFound: true,
        error: err instanceof Error ? err.message : 'Failed to load preset.',
      };
    }
  },
  {
    watch: [presetId],
    getCachedData: (key, nuxtApp) =>
      nuxtApp.isHydrating ? nuxtApp.payload.data[key] : undefined,
  },
);

const activePreset = ref<Preset | null>(initialPresetData.value?.preset ?? null);
const presetChannels = ref<PresetChannel[]>(initialPresetData.value?.channels ?? []);
const allSourceChannels = ref<Channel[]>(initialPresetData.value?.allSourceChannels ?? []);
const loadingPresetChannels = ref(false);
const notFound = ref(initialPresetData.value?.notFound ?? false);

const showCreateModal = ref(false);
const creatingPreset = ref(false);
const createModalError = ref<string | null>(null);
const showUpdateXmlModal = ref(false);

const showAddChannelsModal = ref(false);
const pickerSearch = ref('');
const pickerSourceFilter = ref<string | null>(null);
const pickerSelectedOrder = ref<string[]>([]);
const groupByXmlId = ref(true);
const addingChannels = ref(false);

const editingSourcesRow = ref<PresetChannel | null>(null);
const modalSourceFilter = ref<string | null>(null);
const modalChannelSearch = ref('');
const modalSelectedSources = ref<Array<{ source_id: string; channel_xml_id: string }>>([]);
const savingModalSources = ref(false);

const editingPresetName = ref(initialPresetData.value?.preset?.name ?? '');
const editingPresetDesc = ref(initialPresetData.value?.preset?.description ?? '');
const isEditingHeader = ref(false);
const duplicatingPreset = ref(false);
const channelFilter = ref('');
const selectedRowIds = ref<string[]>([]);
const deletingSelected = ref(false);
const showMoveModal = ref(false);
const moveTargetPresetId = ref('');
const movingSelected = ref(false);
const moveModalError = ref<string | null>(null);
const movedTargetLink = ref<{ slug: string; name: string } | null>(null);
const feedbackMsg = ref<string | null>(null);
const errorMsg = ref<string | null>(initialPresetData.value?.error ?? null);

useHead(() => ({
  title: activePreset.value
    ? `${activePreset.value.name} — Presets — EPG Studio`
    : 'Preset Editor — EPG Studio',
}));

const filteredPresetChannels = computed(() => {
  const q = channelFilter.value.trim().toLowerCase();
  if (!q) return presetChannels.value;
  return presetChannels.value.filter(
    (row) =>
      row.output_display_name.toLowerCase().includes(q) ||
      row.output_channel_id.toLowerCase().includes(q),
  );
});

const hasActiveFilter = computed(() => channelFilter.value.trim().length > 0);

const selectedRowIdSet = computed(() => new Set(selectedRowIds.value));

const selectedCount = computed(() => selectedRowIds.value.length);

const allFilteredSelected = computed(() => {
  if (filteredPresetChannels.value.length === 0) return false;
  const set = selectedRowIdSet.value;
  return filteredPresetChannels.value.every((c) => set.has(c.id));
});

const someFilteredSelected = computed(() => {
  if (filteredPresetChannels.value.length === 0 || allFilteredSelected.value) return false;
  const set = selectedRowIdSet.value;
  return filteredPresetChannels.value.some((c) => set.has(c.id));
});

const otherPresets = computed(() =>
  presets.value.filter((p) => p.id !== activePreset.value?.id),
);

const totalEffectiveProgrammes = computed(() =>
  presetChannels.value.reduce((sum, ch) => sum + ch.active_programme_count, 0),
);

function sourceChannelKey(sourceId: string, xmlId: string): string {
  return `${sourceId}::${xmlId}`;
}

async function loadAllSourceChannels() {
  allSourceChannels.value = await api.getChannels(null, undefined, { includeNowPlaying: true });
}

async function loadPresetDetails(id: string | null, options?: { silent?: boolean }) {
  const silent = options?.silent === true;
  if (!id) {
    notFound.value = true;
    activePreset.value = null;
    presetChannels.value = [];
    return;
  }

  if (!silent) {
    loadingPresetChannels.value = true;
    notFound.value = false;
  }
  errorMsg.value = null;
  try {
    const data = await api.getPresetChannels(id);
    activePreset.value = data.preset;
    presetChannels.value = data.channels;
    const validIds = new Set(data.channels.map((c) => c.id));
    selectedRowIds.value = selectedRowIds.value.filter((rowId) => validIds.has(rowId));
    editingPresetName.value = data.preset.name;
    editingPresetDesc.value = data.preset.description ?? '';
  } catch (err) {
    if (!silent) {
      notFound.value = true;
      activePreset.value = null;
      presetChannels.value = [];
    }
    errorMsg.value = err instanceof Error ? err.message : 'Failed to load preset.';
  } finally {
    if (!silent) {
      loadingPresetChannels.value = false;
    }
  }
}

watch(initialPresetData, (next) => {
  if (!next) return;
  activePreset.value = next.preset;
  presetChannels.value = next.channels;
  allSourceChannels.value = next.allSourceChannels;
  notFound.value = next.notFound;
  errorMsg.value = next.error;
  editingPresetName.value = next.preset?.name ?? '';
  editingPresetDesc.value = next.preset?.description ?? '';
});

watch(presetId, () => {
  channelFilter.value = '';
  selectedRowIds.value = [];
  showMoveModal.value = false;
  movedTargetLink.value = null;
});

watch(sources, () => {
  loadAllSourceChannels();
});

function handleSwitchPreset(event: Event) {
  const nextId = (event.target as HTMLSelectElement).value.trim();
  if (nextId) {
    navigateTo(`/presets/${nextId}`);
  }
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

async function handleSavePresetMeta() {
  if (!activePreset.value || !editingPresetName.value.trim()) return;
  try {
    const updated = await api.updatePreset(activePreset.value.id, {
      name: editingPresetName.value.trim(),
      description: editingPresetDesc.value.trim(),
    });
    activePreset.value = updated;
    presets.value = presets.value.map((p) => (p.id === updated.id ? { ...p, ...updated } : p));
    isEditingHeader.value = false;
    if (import.meta.client && updated.slug && updated.slug !== presetId.value) {
      window.history.replaceState(window.history.state, '', `/presets/${updated.slug}`);
    }
    void refreshPresets().catch(() => {});
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to update preset.';
  }
}

async function handleDeletePreset() {
  if (!activePreset.value) return;
  try {
    await api.deletePreset(activePreset.value.id);
    await refreshPresets();
    await navigateTo('/presets');
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to delete preset.';
  }
}

async function handleDuplicatePreset() {
  if (!activePreset.value || duplicatingPreset.value) return;
  duplicatingPreset.value = true;
  errorMsg.value = null;
  feedbackMsg.value = null;
  try {
    const duplicated = await api.duplicatePreset(activePreset.value.id);
    await refreshPresets();
    await navigateTo(`/presets/${duplicated.slug}`);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to duplicate preset.';
  } finally {
    duplicatingPreset.value = false;
  }
}

async function handleXmlUpdated(result: UpdatePresetXmlResult) {
  showUpdateXmlModal.value = false;
  if (!activePreset.value) return;
  await Promise.all([
    loadPresetDetails(activePreset.value.id, { silent: true }),
    refreshPresets(),
  ]);

  const parts: string[] = [];
  if (result.addedCount > 0) {
    parts.push(
      `Added ${result.addedCount} new ${result.addedCount === 1 ? 'channel' : 'channels'} to the end of the list.`,
    );
  }
  if (result.removedCount > 0) {
    parts.push(
      `Removed ${result.removedCount} missing ${result.removedCount === 1 ? 'channel' : 'channels'}.`,
    );
  } else if (result.missing.length > 0) {
    parts.push(
      `${result.missing.length} preset ${result.missing.length === 1 ? 'channel ID was' : 'channel IDs were'} missing from the XML (kept in preset).`,
    );
  }
  feedbackMsg.value = parts.join(' ') || 'Preset channels checked against XML.';
}

async function handleRowUpdate(
  row: PresetChannel,
  patch: Parameters<typeof api.updatePresetChannel>[2],
) {
  if (!activePreset.value) return;
  errorMsg.value = null;
  try {
    await api.updatePresetChannel(activePreset.value.id, row.id, patch);
    if (patch.sources !== undefined || patch.is_selected !== undefined) {
      await loadPresetDetails(activePreset.value.id, { silent: true });
    }
    void refreshPresets().catch(() => {});
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to update channel mapping.';
  }
}

// Sources & Fallbacks modal helpers
const allChannelByKey = computed(() => {
  const map = new Map<string, Channel>();
  for (const ch of allSourceChannels.value) {
    map.set(sourceChannelKey(ch.source_id, ch.xml_id), ch);
  }
  return map;
});

function getModalSelectedChannel(item: {
  source_id: string;
  channel_xml_id: string;
}): Channel | undefined {
  return allChannelByKey.value.get(sourceChannelKey(item.source_id, item.channel_xml_id));
}

const modalFilteredChannels = computed(() => {
  const q = modalChannelSearch.value.trim().toLowerCase();
  return allSourceChannels.value.filter((ch) => {
    if (modalSourceFilter.value && ch.source_id !== modalSourceFilter.value) return false;
    if (!q) return true;
    return (
      ch.display_name.toLowerCase().includes(q) ||
      ch.xml_id.toLowerCase().includes(q) ||
      ch.source_name.toLowerCase().includes(q) ||
      (ch.now_playing?.title.toLowerCase().includes(q) ?? false) ||
      (ch.now_playing?.sub_title?.toLowerCase().includes(q) ?? false)
    );
  });
});

const modalActiveWinnerIndex = computed(() =>
  modalSelectedSources.value.findIndex((s) => {
    const ch = getModalSelectedChannel(s);
    return (ch?.programme_count ?? 0) > 0;
  }),
);

function openSourcesModal(row: PresetChannel) {
  editingSourcesRow.value = row;
  modalSourceFilter.value = null;
  modalChannelSearch.value = '';
  modalSelectedSources.value = row.sources.map((s) => ({
    source_id: s.source_id,
    channel_xml_id: s.channel_xml_id,
  }));
  void loadAllSourceChannels().catch(() => {});
}

function getModalSourceIndex(ch: Channel): number {
  return modalSelectedSources.value.findIndex(
    (s) => s.source_id === ch.source_id && s.channel_xml_id === ch.xml_id,
  );
}

function toggleModalChannel(ch: Channel) {
  const idx = getModalSourceIndex(ch);
  if (idx >= 0) {
    modalSelectedSources.value = modalSelectedSources.value.filter((_, i) => i !== idx);
  } else {
    modalSelectedSources.value = [
      ...modalSelectedSources.value,
      { source_id: ch.source_id, channel_xml_id: ch.xml_id },
    ];
  }
}

function moveModalSource(index: number, direction: -1 | 1) {
  const target = index + direction;
  if (target < 0 || target >= modalSelectedSources.value.length) return;
  const next = [...modalSelectedSources.value];
  const [moved] = next.splice(index, 1);
  if (!moved) return;
  next.splice(target, 0, moved);
  modalSelectedSources.value = next;
}

function removeModalSource(index: number) {
  modalSelectedSources.value = modalSelectedSources.value.filter((_, i) => i !== index);
}

async function saveModalSources() {
  if (!editingSourcesRow.value || modalSelectedSources.value.length === 0) return;
  savingModalSources.value = true;
  try {
    await handleRowUpdate(editingSourcesRow.value, {
      sources: modalSelectedSources.value,
    });
    editingSourcesRow.value = null;
  } finally {
    savingModalSources.value = false;
  }
}

function isRowSelected(id: string): boolean {
  return selectedRowIdSet.value.has(id);
}

function toggleRowSelection(id: string) {
  if (selectedRowIdSet.value.has(id)) {
    selectedRowIds.value = selectedRowIds.value.filter((item) => item !== id);
  } else {
    selectedRowIds.value = [...selectedRowIds.value, id];
  }
}

function handleBulkSelect(selectAll: boolean) {
  const scopedIds = filteredPresetChannels.value.map((c) => c.id);
  if (scopedIds.length === 0) return;

  if (selectAll) {
    const next = new Set(selectedRowIds.value);
    for (const id of scopedIds) {
      next.add(id);
    }
    selectedRowIds.value = Array.from(next);
  } else {
    const removeSet = new Set(scopedIds);
    selectedRowIds.value = selectedRowIds.value.filter((id) => !removeSet.has(id));
  }
}

function openMoveModal() {
  if (selectedRowIds.value.length === 0 || otherPresets.value.length === 0) return;
  moveModalError.value = null;
  if (!otherPresets.value.some((p) => p.id === moveTargetPresetId.value)) {
    moveTargetPresetId.value = otherPresets.value[0]?.id ?? '';
  }
  showMoveModal.value = true;
}

async function handleMoveSelected() {
  if (
    !activePreset.value ||
    selectedRowIds.value.length === 0 ||
    !moveTargetPresetId.value ||
    movingSelected.value
  ) {
    return;
  }

  movingSelected.value = true;
  moveModalError.value = null;
  errorMsg.value = null;
  feedbackMsg.value = null;
  movedTargetLink.value = null;

  const idsToMove = [...selectedRowIds.value];
  try {
    const res = await api.movePresetChannels(
      activePreset.value.id,
      idsToMove,
      moveTargetPresetId.value,
    );
    const moveIdSet = new Set(idsToMove);
    presetChannels.value = presetChannels.value.filter((c) => !moveIdSet.has(c.id));
    showMoveModal.value = false;
    selectedRowIds.value = [];
    feedbackMsg.value = `Moved ${res.moved} selected ${res.moved === 1 ? 'channel' : 'channels'} to "${res.targetPreset.name}".`;
    movedTargetLink.value = {
      slug: res.targetPreset.slug,
      name: res.targetPreset.name,
    };
    void Promise.all([
      loadPresetDetails(activePreset.value.id, { silent: true }),
      refreshPresets(),
    ]).catch(() => {});
  } catch (err) {
    moveModalError.value =
      err instanceof Error ? err.message : 'Failed to move selected channels.';
  } finally {
    movingSelected.value = false;
  }
}

async function handleDeleteSelected() {
  if (!activePreset.value || selectedRowIds.value.length === 0 || deletingSelected.value || movingSelected.value) return;
  deletingSelected.value = true;
  errorMsg.value = null;
  feedbackMsg.value = null;
  movedTargetLink.value = null;
  const idsToDelete = [...selectedRowIds.value];
  const deleteIdSet = new Set(idsToDelete);
  const previousChannels = presetChannels.value;
  try {
    const res = await api.removePresetChannels(activePreset.value.id, idsToDelete);
    presetChannels.value = presetChannels.value.filter((c) => !deleteIdSet.has(c.id));
    selectedRowIds.value = [];
    feedbackMsg.value = `Deleted ${res.deleted} selected ${res.deleted === 1 ? 'channel' : 'channels'} from "${activePreset.value.name}".`;
    void Promise.all([
      loadPresetDetails(activePreset.value.id, { silent: true }),
      refreshPresets(),
    ]).catch(() => {});
  } catch (err) {
    presetChannels.value = previousChannels;
    errorMsg.value = err instanceof Error ? err.message : 'Failed to delete selected channels.';
  } finally {
    deletingSelected.value = false;
  }
}

async function handleRemoveRow(row: PresetChannel) {
  if (!activePreset.value) return;
  errorMsg.value = null;
  movedTargetLink.value = null;
  const previousChannels = presetChannels.value;
  const previousSelected = selectedRowIds.value;
  presetChannels.value = presetChannels.value.filter((c) => c.id !== row.id);
  selectedRowIds.value = selectedRowIds.value.filter((id) => id !== row.id);
  try {
    await api.removePresetChannel(activePreset.value.id, row.id);
    void Promise.all([
      loadPresetDetails(activePreset.value.id, { silent: true }),
      refreshPresets(),
    ]).catch(() => {});
  } catch (err) {
    presetChannels.value = previousChannels;
    selectedRowIds.value = previousSelected;
    errorMsg.value = err instanceof Error ? err.message : 'Failed to remove channel.';
  }
}

// Channel picker modal helpers
const filteredPickerChannels = computed(() => {
  const q = pickerSearch.value.trim().toLowerCase();
  return allSourceChannels.value.filter((ch) => {
    if (pickerSourceFilter.value && ch.source_id !== pickerSourceFilter.value) return false;
    if (!q) return true;
    return (
      ch.display_name.toLowerCase().includes(q) ||
      ch.xml_id.toLowerCase().includes(q) ||
      ch.source_name.toLowerCase().includes(q)
    );
  });
});

function pickerKey(ch: Channel): string {
  return `${ch.source_id}::${ch.xml_id}`;
}

function isPickerSelected(ch: Channel): boolean {
  return pickerSelectedOrder.value.includes(pickerKey(ch));
}

function pickerOrderIndex(ch: Channel): number {
  return pickerSelectedOrder.value.indexOf(pickerKey(ch));
}

function togglePickerChannel(ch: Channel) {
  const k = pickerKey(ch);
  if (pickerSelectedOrder.value.includes(k)) {
    pickerSelectedOrder.value = pickerSelectedOrder.value.filter((item) => item !== k);
  } else {
    pickerSelectedOrder.value = [...pickerSelectedOrder.value, k];
  }
}

function selectAllFilteredInPicker() {
  const existing = new Set(pickerSelectedOrder.value);
  const additions: string[] = [];
  for (const ch of filteredPickerChannels.value) {
    const k = pickerKey(ch);
    if (!existing.has(k)) {
      additions.push(k);
    }
  }
  pickerSelectedOrder.value = [...pickerSelectedOrder.value, ...additions];
}

function clearPickerSelection() {
  pickerSelectedOrder.value = [];
}

function openAddChannelsModal() {
  pickerSelectedOrder.value = [];
  pickerSearch.value = '';
  pickerSourceFilter.value = null;
  showAddChannelsModal.value = true;
}

async function confirmAddPickerChannels() {
  if (!activePreset.value || pickerSelectedOrder.value.length === 0) return;
  addingChannels.value = true;
  errorMsg.value = null;

  try {
    const channelLookup = new Map<string, Channel>();
    for (const ch of allSourceChannels.value) {
      channelLookup.set(pickerKey(ch), ch);
    }

    const picked = pickerSelectedOrder.value
      .map((k) => channelLookup.get(k))
      .filter((c): c is Channel => Boolean(c));

    const items: Array<{
      output_channel_id: string;
      output_display_name: string;
      output_icon_url?: string | null;
      sources: Array<{ source_id: string; channel_xml_id: string }>;
      is_selected: boolean;
    }> = [];

    if (groupByXmlId.value) {
      const grouped = new Map<string, Channel[]>();
      for (const ch of picked) {
        const key = ch.xml_id.trim().toLowerCase();
        const list = grouped.get(key) ?? [];
        list.push(ch);
        grouped.set(key, list);
      }
      for (const group of grouped.values()) {
        const first = group[0];
        if (!first) continue;
        items.push({
          output_channel_id: first.xml_id,
          output_display_name: first.display_name,
          output_icon_url: first.icon_url,
          sources: group.map((c) => ({
            source_id: c.source_id,
            channel_xml_id: c.xml_id,
          })),
          is_selected: true,
        });
      }
    } else {
      for (const ch of picked) {
        items.push({
          output_channel_id: ch.xml_id,
          output_display_name: ch.display_name,
          output_icon_url: ch.icon_url,
          sources: [{ source_id: ch.source_id, channel_xml_id: ch.xml_id }],
          is_selected: true,
        });
      }
    }

    const res = await api.addPresetChannels(activePreset.value.id, items);
    showAddChannelsModal.value = false;
    feedbackMsg.value = `Added ${res.added} ${res.added === 1 ? 'channel' : 'channels'} to "${activePreset.value.name}".`;
    await Promise.all([
      loadPresetDetails(activePreset.value.id, { silent: true }),
      refreshPresets(),
    ]);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to add channels.';
  } finally {
    addingChannels.value = false;
  }
}
</script>

<template>
  <div class="space-y-5">
    <!-- Preset Selector & Actions Bar -->
    <section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div class="flex flex-wrap items-center gap-2">
        <NuxtLink
          to="/presets"
          class="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
        >
          <ArrowLeft class="w-3.5 h-3.5" />
          <span>All Presets</span>
        </NuxtLink>

        <label for="preset-select" class="text-xs font-semibold text-slate-700 dark:text-slate-300 ml-1 mr-1">
          Active Preset
        </label>
        <select
          id="preset-select"
          :value="activePreset?.slug ?? presetId ?? ''"
          class="px-3 py-2 text-sm font-medium bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 min-w-[220px] focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
          @change="handleSwitchPreset"
        >
          <option v-if="presets.length === 0" value="">No presets created</option>
          <option v-for="p in presets" :key="p.id" :value="p.slug">
            {{ p.name }} ({{ p.total_channels }} {{ p.total_channels === 1 ? 'channel' : 'channels' }})
          </option>
        </select>

        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors whitespace-nowrap shrink-0"
          @click="openCreateModal"
        >
          <Plus class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span>New Preset</span>
        </button>

        <button
          v-if="activePreset"
          type="button"
          :disabled="duplicatingPreset"
          class="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          @click="handleDuplicatePreset"
        >
          <Copy class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span>{{ duplicatingPreset ? 'Duplicating...' : 'Duplicate' }}</span>
        </button>
      </div>

      <div v-if="activePreset" class="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors whitespace-nowrap shrink-0"
          @click="showUpdateXmlModal = true"
        >
          <Upload class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span>Update from XML</span>
        </button>
        <button
          type="button"
          :disabled="sources.length === 0"
          class="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          @click="openAddChannelsModal"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>Add Channels</span>
        </button>
      </div>
    </section>

    <!-- Feedback / Errors -->
    <div
      v-if="errorMsg && !notFound"
      class="p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 text-sm text-red-800 dark:text-red-200"
    >
      {{ errorMsg }}
    </div>
    <div
      v-if="feedbackMsg"
      class="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-sm text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2"
    >
      <span>{{ feedbackMsg }}</span>
      <NuxtLink
        v-if="movedTargetLink"
        :to="`/presets/${movedTargetLink.slug}`"
        class="text-xs font-medium text-emerald-800 dark:text-emerald-300 underline hover:no-underline whitespace-nowrap"
      >
        Open {{ movedTargetLink.name }}
      </NuxtLink>
    </div>

    <!-- Not Found State -->
    <div
      v-if="notFound"
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-6 py-12 text-center"
    >
      <Layers class="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
      <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Preset not found</h3>
      <p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
        The requested preset does not exist or may have been deleted.
      </p>
      <NuxtLink
        to="/presets"
        class="mt-4 inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
      >
        Back to All Presets
      </NuxtLink>
    </div>

    <!-- Active Preset Workspace -->
    <section
      v-else-if="activePreset"
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      <!-- Preset Header & Bulk Controls -->
      <div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div v-if="!isEditingHeader" class="min-w-0">
          <div class="flex items-center gap-3">
            <h2 class="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">{{ activePreset.name }}</h2>
            <button
              type="button"
              class="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:underline whitespace-nowrap"
              @click="isEditingHeader = true"
            >
              Rename
            </button>
            <button
              type="button"
              class="text-xs font-medium text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:underline whitespace-nowrap"
              @click="handleDeletePreset"
            >
              Delete
            </button>
          </div>
          <p v-if="activePreset.description" class="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {{ activePreset.description }}
          </p>
          <p v-else class="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Source priority is evaluated top-to-bottom per channel; the first source with programmes
            available provides the schedule for Projects using this preset.
          </p>
        </div>

        <form
          v-else
          class="flex flex-wrap items-center gap-2 flex-1"
          @submit.prevent="handleSavePresetMeta"
        >
          <input
            v-model="editingPresetName"
            type="text"
            required
            class="px-2.5 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
            placeholder="Preset name"
          />
          <input
            v-model="editingPresetDesc"
            type="text"
            class="px-2.5 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 flex-1 min-w-[200px]"
            placeholder="Description (optional)"
          />
          <button
            type="submit"
            class="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700"
          >
            Save
          </button>
          <button
            type="button"
            class="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700"
            @click="isEditingHeader = false"
          >
            Cancel
          </button>
        </form>

        <div class="flex flex-wrap items-center gap-3 shrink-0">
          <div class="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <template v-if="selectedCount > 0">
              {{ selectedCount }} selected ·
            </template>
            {{ presetChannels.length }} {{ presetChannels.length === 1 ? 'channel' : 'channels' }} ·
            {{ formatNumber(totalEffectiveProgrammes) }} programmes
          </div>
          <div v-if="presetChannels.length > 0" class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              :disabled="hasActiveFilter && filteredPresetChannels.length === 0"
              class="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 whitespace-nowrap disabled:opacity-50"
              @click="handleBulkSelect(true)"
            >
              {{ hasActiveFilter ? 'Select Filtered' : 'Select All' }}
            </button>
            <button
              type="button"
              :disabled="selectedCount === 0 || (hasActiveFilter && filteredPresetChannels.length === 0)"
              class="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 whitespace-nowrap disabled:opacity-50"
              @click="handleBulkSelect(false)"
            >
              {{ hasActiveFilter ? 'Deselect Filtered' : 'Deselect All' }}
            </button>
            <button
              type="button"
              :disabled="selectedCount === 0 || otherPresets.length === 0 || movingSelected || deletingSelected"
              :title="otherPresets.length === 0 ? 'Create another preset first to move channels' : 'Move selected channels to another preset'"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-800 border border-blue-200 dark:border-blue-800/70 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
              @click="openMoveModal"
            >
              <ArrowRightLeft class="w-3.5 h-3.5" />
              <span>
                {{
                  selectedCount > 0
                    ? `Move Selected (${selectedCount})`
                    : 'Move Selected'
                }}
              </span>
            </button>
            <button
              type="button"
              :disabled="selectedCount === 0 || deletingSelected || movingSelected"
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

      <!-- Channel Name Filter Bar -->
      <div
        v-if="!loadingPresetChannels && presetChannels.length > 0"
        class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div class="relative flex-1 max-w-md">
          <Search class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            v-model="channelFilter"
            type="text"
            aria-label="Filter preset channels by name"
            placeholder="Filter channels by name or XML ID..."
            class="w-full pl-9 pr-8 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
          />
          <button
            v-if="hasActiveFilter"
            type="button"
            class="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 absolute right-1.5 top-1/2 -translate-y-1/2 rounded"
            title="Clear filter"
            aria-label="Clear channel filter"
            @click="channelFilter = ''"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <div class="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
          <template v-if="hasActiveFilter">
            Showing {{ filteredPresetChannels.length }} of {{ presetChannels.length }} channels
          </template>
          <template v-else>
            {{ presetChannels.length }} {{ presetChannels.length === 1 ? 'channel' : 'channels' }}
          </template>
        </div>
      </div>

      <div v-if="loadingPresetChannels" class="p-6 space-y-2.5">
        <div class="h-12 bg-slate-100 dark:bg-slate-800 rounded animate-pulse"></div>
        <div class="h-12 bg-slate-100 dark:bg-slate-800 rounded animate-pulse"></div>
      </div>

      <div v-else-if="presetChannels.length === 0" class="px-6 py-12 text-center">
        <p class="text-sm text-slate-600 dark:text-slate-400">
          This preset has no channels yet. Add channels from your parsed SQLite sources and arrange
          any number of fallback channels in priority order.
        </p>
        <button
          type="button"
          :disabled="sources.length === 0"
          class="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50"
          @click="openAddChannelsModal"
        >
          <Plus class="w-4 h-4" />
          <span>Add Channels from Sources</span>
        </button>
      </div>

      <div v-else-if="filteredPresetChannels.length === 0" class="px-6 py-12 text-center">
        <p class="text-sm text-slate-600 dark:text-slate-400">
          No preset channels match "<span class="font-medium text-slate-900 dark:text-slate-100">{{ channelFilter.trim() }}</span>".
        </p>
        <button
          type="button"
          class="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
          @click="channelFilter = ''"
        >
          Clear Filter
        </button>
      </div>

      <!-- Channel Mapping Table with Ordered Fallback Arrays -->
      <div v-else class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-400">
              <th class="py-2.5 px-3 w-20">
                <label class="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    :checked="allFilteredSelected"
                    :indeterminate="someFilteredSelected"
                    :title="allFilteredSelected ? 'Deselect visible channels' : 'Select visible channels'"
                    aria-label="Toggle select all visible channels"
                    class="w-4 h-4 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-blue-600 focus:ring-blue-600"
                    @change="handleBulkSelect(!allFilteredSelected)"
                  />
                  <span>Select</span>
                </label>
              </th>
              <th class="py-2.5 px-3 w-56">Output Channel</th>
              <th class="py-2.5 px-3">Currently Playing</th>
              <th class="py-2.5 px-3 w-44">Fallbacks</th>
              <th class="py-2.5 px-3 text-right w-28">Resolved</th>
              <th class="py-2.5 px-3 text-right w-12"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-slate-800 text-sm align-top">
            <tr
              v-for="row in filteredPresetChannels"
              :key="row.id"
              class="transition-colors"
              :class="
                isRowSelected(row.id)
                  ? 'bg-blue-50/50 dark:bg-blue-950/25'
                  : 'bg-white dark:bg-slate-900 hover:bg-slate-50/40 dark:hover:bg-slate-800/40'
              "
            >
              <!-- Row Selection Checkbox -->
              <td class="py-3.5 px-3">
                <input
                  type="checkbox"
                  :checked="isRowSelected(row.id)"
                  :title="isRowSelected(row.id) ? 'Deselect channel' : 'Select channel'"
                  :aria-label="isRowSelected(row.id) ? `Deselect ${row.output_display_name}` : `Select ${row.output_display_name}`"
                  class="w-4 h-4 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-blue-600 focus:ring-blue-600 cursor-pointer"
                  @change="toggleRowSelection(row.id)"
                />
              </td>

              <!-- Output Name & XML ID -->
              <td class="py-3 px-3 space-y-2 min-w-[230px]">
                <div>
                  <label class="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                    Channel Name
                  </label>
                  <input
                    v-model="row.output_display_name"
                    type="text"
                    aria-label="Output display name"
                    placeholder="Custom channel name"
                    class="w-full px-2.5 py-1 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-blue-600 dark:focus:border-blue-500 focus:ring-2 focus:ring-blue-600/15 dark:focus:ring-blue-500/20 rounded focus:outline-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-medium"
                    @change="
                      handleRowUpdate(row, {
                        output_display_name: row.output_display_name.trim(),
                      })
                    "
                  />
                </div>
                <div>
                  <label class="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                    Channel ID
                  </label>
                  <input
                    v-model="row.output_channel_id"
                    type="text"
                    aria-label="Output XML channel ID"
                    placeholder="custom.channel.id"
                    class="w-full px-2.5 py-1 font-mono text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-blue-600 dark:focus:border-blue-500 focus:ring-2 focus:ring-blue-600/15 dark:focus:ring-blue-500/20 rounded focus:outline-none text-slate-700 dark:text-slate-300 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    @change="
                      handleRowUpdate(row, {
                        output_channel_id: row.output_channel_id.trim(),
                      })
                    "
                  />
                </div>
              </td>

              <!-- Currently Playing Preview -->
              <td class="py-3.5 px-3 min-w-[240px] max-w-md">
                <div v-if="row.now_playing" class="flex items-start gap-2">
                  <span
                    class="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0"
                    aria-hidden="true"
                  ></span>
                  <div class="min-w-0">
                    <div class="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                      {{ row.now_playing.title }}
                    </div>
                    <div
                      v-if="row.now_playing.sub_title"
                      class="text-xs text-slate-600 dark:text-slate-300 truncate"
                    >
                      {{ row.now_playing.sub_title }}
                    </div>
                    <div class="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {{
                        formatProgrammeTimeRange(
                          row.now_playing.start_iso,
                          row.now_playing.stop_iso,
                          row.now_playing.start_time,
                          row.now_playing.stop_time,
                          isHydrated,
                        )
                      }}
                    </div>
                  </div>
                </div>
                <div v-else class="text-xs text-slate-400 dark:text-slate-500">
                  <template v-if="row.sources.length === 0">No sources mapped</template>
                  <template v-else-if="row.active_programme_count === 0">No EPG programmes</template>
                  <template v-else>Nothing airing right now</template>
                </div>
              </td>

              <!-- Fallback Count & Modal Trigger -->
              <td class="py-3.5 px-3 whitespace-nowrap">
                <div class="flex flex-col items-start gap-1.5">
                  <span class="font-mono text-xs font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                    {{ row.sources.length }} {{ row.sources.length === 1 ? 'fallback' : 'fallbacks' }}
                  </span>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
                    @click="openSourcesModal(row)"
                  >
                    <SlidersHorizontal class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>Edit Fallbacks</span>
                  </button>
                </div>
              </td>

              <!-- Resolved Programme Count -->
              <td class="py-3.5 px-3 text-right whitespace-nowrap">
                <div class="font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums font-medium">
                  {{ row.active_programme_count }} progs
                </div>
                <div
                  v-if="row.active_source_name"
                  class="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[120px] ml-auto mt-0.5"
                  :title="row.active_source_name"
                >
                  {{ row.active_source_name }}
                </div>
              </td>

              <!-- Delete Channel Row -->
              <td class="py-3 px-3 text-right">
                <button
                  type="button"
                  class="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors"
                  title="Remove channel from preset"
                  @click="handleRemoveRow(row)"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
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

    <UpdatePresetXmlModal
      v-if="activePreset"
      :open="showUpdateXmlModal"
      :preset-id="activePreset.id"
      :preset-name="activePreset.name"
      @close="showUpdateXmlModal = false"
      @updated="handleXmlUpdated"
    />

    <!-- Add Channels Picker Modal -->
    <div
      v-if="showAddChannelsModal"
      class="fixed inset-0 z-50 bg-slate-900/40 dark:bg-black/65 flex items-center justify-center p-4"
      @click.self="showAddChannelsModal = false"
    >
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-3xl max-h-[82vh] flex flex-col shadow-lg overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100">Add Channels to Preset</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Select channels in the order you want them prioritized. Matching XML IDs can be
              grouped automatically into a single fallback stack.
            </p>
          </div>
          <button
            type="button"
            class="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
            @click="showAddChannelsModal = false"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 space-y-3">
          <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div class="relative flex-1">
              <Search class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                v-model="pickerSearch"
                type="text"
                placeholder="Filter channels by name or XML ID..."
                class="w-full pl-9 pr-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
              />
            </div>
            <select
              v-model="pickerSourceFilter"
              class="px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
            >
              <option :value="null">All Sources</option>
              <option v-for="s in sources" :key="s.id" :value="s.id">
                {{ s.name }}
              </option>
            </select>
            <div class="flex items-center gap-2 shrink-0">
              <button
                type="button"
                class="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 whitespace-nowrap"
                @click="selectAllFilteredInPicker"
              >
                Select Visible
              </button>
              <button
                type="button"
                class="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 whitespace-nowrap"
                @click="clearPickerSelection"
              >
                Clear
              </button>
            </div>
          </div>

          <label class="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              v-model="groupByXmlId"
              type="checkbox"
              class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-blue-600 focus:ring-blue-600"
            />
            <span>Group matching XML IDs into one channel with ordered fallbacks</span>
          </label>
        </div>

        <div class="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
          <div v-if="filteredPickerChannels.length === 0" class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No matching channels available.
          </div>
          <label
            v-for="ch in filteredPickerChannels"
            :key="pickerKey(ch)"
            class="flex items-center justify-between gap-4 px-5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
          >
            <div class="flex items-center gap-3 min-w-0">
              <input
                type="checkbox"
                :checked="isPickerSelected(ch)"
                class="w-4 h-4 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-blue-600 focus:ring-blue-600"
                @change="togglePickerChannel(ch)"
              />
              <div class="min-w-0">
                <div class="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{{ ch.display_name }}</div>
                <div class="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                  <span class="font-mono">{{ ch.xml_id }}</span>
                  <span aria-hidden="true">·</span>
                  <span>{{ ch.source_name }}</span>
                  <span
                    v-if="pickerOrderIndex(ch) >= 0"
                    class="font-mono text-blue-600 dark:text-blue-400"
                  >
                    · #{{ pickerOrderIndex(ch) + 1 }}
                  </span>
                </div>
              </div>
            </div>
            <span class="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
              {{ ch.programme_count }} programmes
            </span>
          </label>
        </div>

        <div class="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900">
          <span class="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {{ pickerSelectedOrder.length }} selected
          </span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70"
              @click="showAddChannelsModal = false"
            >
              Cancel
            </button>
            <button
              type="button"
              :disabled="pickerSelectedOrder.length === 0 || addingChannels"
              class="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
              @click="confirmAddPickerChannels"
            >
              {{ addingChannels ? 'Adding...' : 'Add Selected Channels' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Select Sources & Fallbacks Modal -->
    <div
      v-if="editingSourcesRow"
      class="fixed inset-0 z-50 bg-slate-900/40 dark:bg-black/65 flex items-center justify-center p-4"
      @click.self="editingSourcesRow = null"
    >
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-5xl max-h-[85vh] flex flex-col shadow-lg overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div class="min-w-0">
            <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              Sources &amp; Fallbacks — {{ editingSourcesRow.output_display_name }}
            </h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Check channels from any source on the left to include in the fallback stack for
              <span class="font-mono text-slate-700 dark:text-slate-300">{{ editingSourcesRow.output_channel_id }}</span>.
              The first channel in priority order on the right with programmes available is exported.
            </p>
          </div>
          <button
            type="button"
            class="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
            @click="editingSourcesRow = null"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- 2-Column Body: Available Channels (Left) & Selected Fallbacks (Right) -->
        <div class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-y-auto lg:overflow-hidden">
          <!-- Left Column: Available Channels -->
          <div class="flex flex-col min-h-[280px] lg:min-h-0">
            <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
              <div class="flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Available Channels ({{ modalFilteredChannels.length }})
                </span>
              </div>
              <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div class="relative flex-1">
                  <Search class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    v-model="modalChannelSearch"
                    type="text"
                    placeholder="Filter by name, XML ID, source, or now playing..."
                    class="w-full pl-9 pr-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
                  />
                </div>
                <select
                  v-model="modalSourceFilter"
                  class="px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                >
                  <option :value="null">All Sources</option>
                  <option v-for="s in sources" :key="s.id" :value="s.id">
                    {{ s.name }}
                  </option>
                </select>
              </div>
            </div>

            <div class="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
              <div
                v-if="modalFilteredChannels.length === 0"
                class="p-8 text-center text-sm text-slate-500 dark:text-slate-400"
              >
                {{
                  allSourceChannels.length === 0
                    ? 'No parsed source channels yet. Import an EPG source in Sources first.'
                    : 'No channels match your filter.'
                }}
              </div>
              <label
                v-for="ch in modalFilteredChannels"
                :key="`ms-${ch.source_id}-${ch.xml_id}`"
                class="flex items-start justify-between gap-3 px-5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
              >
                <div class="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    :checked="getModalSourceIndex(ch) >= 0"
                    class="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-blue-600 focus:ring-blue-600 shrink-0"
                    @change="toggleModalChannel(ch)"
                  />
                  <div class="min-w-0 space-y-0.5">
                    <div class="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{{ ch.display_name }}</div>
                    <div class="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                      <span class="font-mono">{{ ch.xml_id }}</span>
                      <span aria-hidden="true">·</span>
                      <span>{{ ch.source_name }}</span>
                      <span
                        v-if="getModalSourceIndex(ch) >= 0"
                        class="font-mono text-blue-600 dark:text-blue-400"
                      >
                        · Priority #{{ getModalSourceIndex(ch) + 1 }}
                      </span>
                    </div>
                    <div v-if="ch.now_playing" class="flex items-center gap-1.5 text-xs min-w-0 pt-0.5">
                      <span
                        class="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                        aria-hidden="true"
                      ></span>
                      <span class="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {{ ch.now_playing.title }}
                      </span>
                      <span
                        v-if="ch.now_playing.sub_title"
                        class="text-slate-500 dark:text-slate-400 truncate hidden sm:inline"
                      >
                        — {{ ch.now_playing.sub_title }}
                      </span>
                      <span class="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        ({{
                          formatProgrammeTimeRange(
                            ch.now_playing.start_iso,
                            ch.now_playing.stop_iso,
                            ch.now_playing.start_time,
                            ch.now_playing.stop_time,
                            isHydrated,
                          )
                        }})
                      </span>
                    </div>
                    <div v-else class="text-[11px] text-slate-400 dark:text-slate-500 pt-0.5">
                      {{ ch.programme_count === 0 ? 'No EPG programmes' : 'Nothing airing right now' }}
                    </div>
                  </div>
                </div>
                <span class="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums shrink-0 pt-0.5">
                  {{ ch.programme_count }} progs
                </span>
              </label>
            </div>
          </div>

          <!-- Right Column: Selected Fallbacks -->
          <div class="flex flex-col min-h-[240px] lg:min-h-0 bg-slate-50/70 dark:bg-slate-800/40">
            <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Selected Fallbacks ({{ modalSelectedSources.length }})
              </span>
              <span v-if="modalSelectedSources.length === 0" class="text-xs text-red-600 dark:text-red-400">
                Select at least one channel on the left
              </span>
            </div>

            <div class="flex-1 overflow-y-auto p-4 space-y-2">
              <div
                v-if="modalSelectedSources.length === 0"
                class="py-8 text-center text-xs text-slate-500 dark:text-slate-400"
              >
                No fallback channels selected yet. Check channels on the left to add them here.
              </div>
              <div
                v-for="(item, idx) in modalSelectedSources"
                :key="`sel-${item.source_id}-${item.channel_xml_id}`"
                class="px-3 py-2 bg-white dark:bg-slate-900 border rounded text-xs space-y-1"
                :class="
                  idx === modalActiveWinnerIndex
                    ? 'border-emerald-300 dark:border-emerald-700/80'
                    : 'border-slate-200 dark:border-slate-700'
                "
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="font-mono text-slate-400 dark:text-slate-500 tabular-nums w-4 text-right shrink-0">
                      {{ idx + 1 }}.
                    </span>
                    <span class="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {{ getModalSelectedChannel(item)?.source_name ?? `Source #${item.source_id}` }}
                    </span>
                    <span class="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                    <span class="text-slate-700 dark:text-slate-300 truncate">
                      {{ getModalSelectedChannel(item)?.display_name ?? item.channel_xml_id }}
                    </span>
                    <span class="font-mono text-slate-400 dark:text-slate-500 truncate hidden sm:inline">
                      {{ item.channel_xml_id }}
                    </span>
                  </div>

                  <div class="flex items-center gap-2 shrink-0">
                    <span class="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {{ getModalSelectedChannel(item)?.programme_count ?? 0 }}
                      progs
                    </span>
                    <span
                      class="w-14 text-right font-medium"
                      :class="
                        idx === modalActiveWinnerIndex
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : (getModalSelectedChannel(item)?.programme_count ?? 0) === 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-400 dark:text-slate-500'
                      "
                    >
                      {{
                        idx === modalActiveWinnerIndex
                          ? 'Active'
                          : (getModalSelectedChannel(item)?.programme_count ?? 0) === 0
                            ? 'Empty'
                            : 'Standby'
                      }}
                    </span>
                    <div class="inline-flex items-center gap-0.5">
                      <button
                        type="button"
                        :disabled="idx === 0"
                        class="p-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-30"
                        title="Move up"
                        @click="moveModalSource(idx, -1)"
                      >
                        <ArrowUp class="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        :disabled="idx === modalSelectedSources.length - 1"
                        class="p-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-30"
                        title="Move down"
                        @click="moveModalSource(idx, 1)"
                      >
                        <ArrowDown class="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        class="p-0.5 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                        title="Remove"
                        @click="removeModalSource(idx)"
                      >
                        <X class="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <div class="pl-6 space-y-0.5 min-w-0">
                  <template v-if="getModalSelectedChannel(item)?.now_playing">
                    <div class="flex items-center gap-2 min-w-0">
                      <span
                        class="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                        aria-hidden="true"
                      ></span>
                      <span class="text-slate-800 dark:text-slate-200 font-medium truncate">
                        {{ getModalSelectedChannel(item)!.now_playing!.title }}
                      </span>
                      <span class="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {{
                          formatProgrammeTimeRange(
                            getModalSelectedChannel(item)!.now_playing!.start_iso,
                            getModalSelectedChannel(item)!.now_playing!.stop_iso,
                            getModalSelectedChannel(item)!.now_playing!.start_time,
                            getModalSelectedChannel(item)!.now_playing!.stop_time,
                            isHydrated,
                          )
                        }}
                      </span>
                    </div>
                    <p
                      v-if="getModalSelectedChannel(item)!.now_playing!.sub_title"
                      class="pl-3.5 text-[11px] text-slate-600 dark:text-slate-300 truncate"
                    >
                      {{ getModalSelectedChannel(item)!.now_playing!.sub_title }}
                    </p>
                    <p
                      v-if="getModalSelectedChannel(item)!.now_playing!.description"
                      class="pl-3.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2"
                    >
                      {{ getModalSelectedChannel(item)!.now_playing!.description }}
                    </p>
                  </template>
                  <span v-else class="text-[11px] text-slate-400 dark:text-slate-500">
                    {{
                      (getModalSelectedChannel(item)?.programme_count ?? 0) === 0
                        ? 'No EPG programmes'
                        : 'Nothing airing right now'
                    }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900 shrink-0">
          <span class="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {{ modalSelectedSources.length }} selected
          </span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70"
              @click="editingSourcesRow = null"
            >
              Cancel
            </button>
            <button
              type="button"
              :disabled="modalSelectedSources.length === 0 || savingModalSources"
              class="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
              @click="saveModalSources"
            >
              {{ savingModalSources ? 'Saving...' : 'Save Sources' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Move Selected Channels Modal -->
    <div
      v-if="showMoveModal && activePreset"
      class="fixed inset-0 z-50 bg-slate-900/40 dark:bg-black/65 flex items-center justify-center p-4"
      @click.self="showMoveModal = false"
    >
      <form
        class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-md shadow-lg overflow-hidden"
        @submit.prevent="handleMoveSelected"
      >
        <div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100">
              Move {{ selectedCount }} Selected {{ selectedCount === 1 ? 'Channel' : 'Channels' }}
            </h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Fallback sources and Project references are preserved automatically.
            </p>
          </div>
          <button
            type="button"
            class="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="Close modal"
            @click="showMoveModal = false"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="p-5 space-y-4">
          <div
            v-if="moveModalError"
            class="p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 text-xs text-red-800 dark:text-red-200"
          >
            {{ moveModalError }}
          </div>

          <div class="space-y-1.5">
            <label
              for="move-target-preset"
              class="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Destination Preset
            </label>
            <select
              id="move-target-preset"
              v-model="moveTargetPresetId"
              required
              class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
            >
              <option v-for="p in otherPresets" :key="p.id" :value="p.id">
                {{ p.name }} ({{ p.total_channels }} {{ p.total_channels === 1 ? 'channel' : 'channels' }})
              </option>
            </select>
          </div>

          <p class="text-xs text-slate-500 dark:text-slate-400">
            Channels will be removed from
            <span class="font-medium text-slate-700 dark:text-slate-200">{{ activePreset.name }}</span>
            and appended to the selected destination preset.
          </p>
        </div>

        <div class="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 bg-slate-50/70 dark:bg-slate-800/40">
          <button
            type="button"
            class="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70"
            @click="showMoveModal = false"
          >
            Cancel
          </button>
          <button
            type="submit"
            :disabled="!moveTargetPresetId || movingSelected"
            class="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            <ArrowRightLeft class="w-3.5 h-3.5" />
            <span>{{ movingSelected ? 'Moving...' : 'Move Channels' }}</span>
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
