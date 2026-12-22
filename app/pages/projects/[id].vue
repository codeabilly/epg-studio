<script setup lang="ts">
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  CheckSquare,
  Copy,
  Download,
  FolderKanban,
  Plus,
  Search,
  SlidersHorizontal,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-vue-next';
import type { CreateProjectSubmitPayload } from '~/components/CreateProjectModal.vue';
import type {
  PresetChannelOption,
  Project,
  ProjectChannel,
  UpdatePresetXmlResult,
} from '~/types/epg';
import { formatNumber, formatProgrammeTimeRange, useHydrated } from '~/utils/format';

definePageMeta({ auth: true });

const api = useApi();
const route = useRoute();
const { presets, projects, refreshProjects, refreshAll } = useWorkspaceData();
const isHydrated = useHydrated();

const projectId = computed(() => {
  const raw = route.params.id;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
});

const { data: initialProjectData } = await useAsyncData(
  () => `project-detail-${projectId.value ?? 'missing'}`,
  async () => {
    const id = projectId.value;
    const allPresetChannelsPromise = api.getAllPresetChannels();
    if (!id) {
      const allPresetChannels = await allPresetChannelsPromise.catch(() => [] as PresetChannelOption[]);
      return {
        project: null as Project | null,
        channels: [] as ProjectChannel[],
        allPresetChannels,
        notFound: true,
        error: null as string | null,
      };
    }
    try {
      const [detail, allPresetChannels] = await Promise.all([
        api.getProjectChannels(id),
        allPresetChannelsPromise,
      ]);
      return {
        project: detail.project,
        channels: detail.channels,
        allPresetChannels,
        notFound: false,
        error: null as string | null,
      };
    } catch (err) {
      const allPresetChannels = await allPresetChannelsPromise.catch(() => [] as PresetChannelOption[]);
      return {
        project: null as Project | null,
        channels: [] as ProjectChannel[],
        allPresetChannels,
        notFound: true,
        error: err instanceof Error ? err.message : 'Failed to load project.',
      };
    }
  },
  {
    watch: [projectId],
    getCachedData: (key, nuxtApp) =>
      nuxtApp.isHydrating ? nuxtApp.payload.data[key] : undefined,
  },
);

const activeProject = ref<Project | null>(initialProjectData.value?.project ?? null);
const projectChannels = ref<ProjectChannel[]>(initialProjectData.value?.channels ?? []);
const allPresetChannels = ref<PresetChannelOption[]>(
  initialProjectData.value?.allPresetChannels ?? [],
);
const loadingProjectChannels = ref(false);
const notFound = ref(initialProjectData.value?.notFound ?? false);

const showCreateModal = ref(false);
const creatingProject = ref(false);
const createModalError = ref<string | null>(null);
const showUpdateXmlModal = ref(false);

const showAddChannelsModal = ref(false);
const pickerSearch = ref('');
const pickerPresetFilter = ref<string | null>(null);
const pickerSelectedOrder = ref<string[]>([]);
const groupByXmlId = ref(true);
const addingChannels = ref(false);

const editingFallbacksRow = ref<ProjectChannel | null>(null);
const modalPresetFilter = ref<string | null>(null);
const modalChannelSearch = ref('');
const modalSelectedPresetChannelIds = ref<string[]>([]);
const savingModalFallbacks = ref(false);

const editingProjectName = ref(initialProjectData.value?.project?.name ?? '');
const editingProjectDesc = ref(initialProjectData.value?.project?.description ?? '');
const isEditingHeader = ref(false);
const duplicatingProject = ref(false);
const channelFilter = ref('');
const feedbackMsg = ref<string | null>(null);
const errorMsg = ref<string | null>(initialProjectData.value?.error ?? null);

useHead(() => ({
  title: activeProject.value
    ? `${activeProject.value.name} — Projects — EPG Studio`
    : 'Project Editor — EPG Studio',
}));

const filteredProjectChannels = computed(() => {
  const q = channelFilter.value.trim().toLowerCase();
  if (!q) return projectChannels.value;
  return projectChannels.value.filter(
    (row) =>
      row.output_display_name.toLowerCase().includes(q) ||
      row.output_channel_id.toLowerCase().includes(q),
  );
});

const hasActiveFilter = computed(() => channelFilter.value.trim().length > 0);

type ProjectChannelSortKey = 'order' | 'name' | 'presets' | 'export';
type SortDirection = 'asc' | 'desc';

const sortKey = ref<ProjectChannelSortKey>('order');
const sortDirection = ref<SortDirection>('asc');

function toggleSort(key: Exclude<ProjectChannelSortKey, 'order'>) {
  if (sortKey.value === key) {
    sortDirection.value = sortDirection.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortKey.value = key;
    sortDirection.value = key === 'name' ? 'asc' : 'desc';
  }
}

function handleSortKeyChange(event: Event) {
  const next = (event.target as HTMLSelectElement).value as ProjectChannelSortKey;
  if (next !== 'order' && next !== 'name' && next !== 'presets' && next !== 'export') return;
  sortKey.value = next;
  if (next === 'order' || next === 'name') {
    sortDirection.value = 'asc';
  } else {
    sortDirection.value = 'desc';
  }
}

function getAriaSort(key: Exclude<ProjectChannelSortKey, 'order'>): 'ascending' | 'descending' | 'none' {
  if (sortKey.value !== key) return 'none';
  return sortDirection.value === 'asc' ? 'ascending' : 'descending';
}

const sortedProjectChannels = computed(() => {
  if (sortKey.value === 'order') return filteredProjectChannels.value;
  const multiplier = sortDirection.value === 'asc' ? 1 : -1;
  return [...filteredProjectChannels.value].sort((a, b) => {
    let diff = 0;
    if (sortKey.value === 'name') {
      diff = a.output_display_name.localeCompare(b.output_display_name, undefined, {
        sensitivity: 'base',
        numeric: true,
      });
    } else if (sortKey.value === 'presets') {
      diff = a.presets.length - b.presets.length;
    } else {
      diff = a.is_selected - b.is_selected;
    }
    if (diff !== 0) return diff * multiplier;
    return a.output_display_name.localeCompare(b.output_display_name, undefined, {
      sensitivity: 'base',
      numeric: true,
    });
  });
});

const selectedCount = computed(
  () => projectChannels.value.filter((c) => c.is_selected === 1).length,
);

const totalEffectiveProgrammes = computed(() =>
  projectChannels.value
    .filter((c) => c.is_selected === 1)
    .reduce((sum, ch) => sum + ch.active_programme_count, 0),
);

async function loadAllPresetChannels() {
  allPresetChannels.value = await api.getAllPresetChannels();
}

async function loadProjectDetails(id: string | null, options?: { silent?: boolean }) {
  const silent = options?.silent === true;
  if (!id) {
    notFound.value = true;
    activeProject.value = null;
    projectChannels.value = [];
    return;
  }

  if (!silent) {
    loadingProjectChannels.value = true;
    notFound.value = false;
  }
  errorMsg.value = null;
  try {
    const data = await api.getProjectChannels(id);
    activeProject.value = data.project;
    projectChannels.value = data.channels;
    editingProjectName.value = data.project.name;
    editingProjectDesc.value = data.project.description ?? '';
  } catch (err) {
    if (!silent) {
      notFound.value = true;
      activeProject.value = null;
      projectChannels.value = [];
    }
    errorMsg.value = err instanceof Error ? err.message : 'Failed to load project.';
  } finally {
    if (!silent) {
      loadingProjectChannels.value = false;
    }
  }
}

watch(initialProjectData, (next) => {
  if (!next) return;
  activeProject.value = next.project;
  projectChannels.value = next.channels;
  allPresetChannels.value = next.allPresetChannels;
  notFound.value = next.notFound;
  errorMsg.value = next.error;
  editingProjectName.value = next.project?.name ?? '';
  editingProjectDesc.value = next.project?.description ?? '';
});

const activeProjectIdState = useState<string | null>('epg-active-project-id', () => null);
watch(
  () => activeProject.value?.id ?? null,
  (id) => {
    activeProjectIdState.value = id;
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  activeProjectIdState.value = null;
});

watch(projectId, () => {
  channelFilter.value = '';
});

watch(presets, () => {
  void loadAllPresetChannels().catch(() => {});
});

function handleSwitchProject(event: Event) {
  const nextId = (event.target as HTMLSelectElement).value.trim();
  if (nextId) {
    navigateTo(`/projects/${nextId}`);
  }
}

function openCreateModal() {
  createModalError.value = null;
  showCreateModal.value = true;
}

async function handleCreateProject(payload: CreateProjectSubmitPayload) {
  creatingProject.value = true;
  createModalError.value = null;
  errorMsg.value = null;
  try {
    const created = await api.createProject(payload);
    showCreateModal.value = false;
    await refreshAll();
    await navigateTo(`/projects/${created.slug}`);
  } catch (err) {
    createModalError.value = err instanceof Error ? err.message : 'Failed to create project.';
  } finally {
    creatingProject.value = false;
  }
}

async function handleSaveProjectMeta() {
  if (!activeProject.value || !editingProjectName.value.trim()) return;
  try {
    const updated = await api.updateProject(activeProject.value.id, {
      name: editingProjectName.value.trim(),
      description: editingProjectDesc.value.trim(),
    });
    activeProject.value = updated;
    projects.value = projects.value.map((p) => (p.id === updated.id ? { ...p, ...updated } : p));
    isEditingHeader.value = false;
    if (import.meta.client && updated.slug && updated.slug !== projectId.value) {
      window.history.replaceState(window.history.state, '', `/projects/${updated.slug}`);
    }
    void refreshProjects().catch(() => {});
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to update project.';
  }
}

async function handleDeleteProject() {
  if (!activeProject.value) return;
  try {
    await api.deleteProject(activeProject.value.id);
    await refreshProjects();
    await navigateTo('/projects');
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to delete project.';
  }
}

async function handleDuplicateProject() {
  if (!activeProject.value || duplicatingProject.value) return;
  duplicatingProject.value = true;
  errorMsg.value = null;
  feedbackMsg.value = null;
  try {
    const duplicated = await api.duplicateProject(activeProject.value.id);
    await refreshProjects();
    await navigateTo(`/projects/${duplicated.slug}`);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to duplicate project.';
  } finally {
    duplicatingProject.value = false;
  }
}

async function handleXmlUpdated(result: UpdatePresetXmlResult) {
  showUpdateXmlModal.value = false;
  if (!activeProject.value) return;
  await Promise.all([
    loadProjectDetails(activeProject.value.id, { silent: true }),
    refreshProjects(),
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
      `${result.missing.length} project ${result.missing.length === 1 ? 'channel ID was' : 'channel IDs were'} missing from the XML (kept in project).`,
    );
  }
  feedbackMsg.value = parts.join(' ') || 'Project channels checked against XML.';
}

async function handleRowUpdate(
  row: ProjectChannel,
  patch: Parameters<typeof api.updateProjectChannel>[2],
) {
  if (!activeProject.value) return;
  errorMsg.value = null;
  const previousSelected = row.is_selected;
  if (patch.is_selected !== undefined) {
    row.is_selected = patch.is_selected ? 1 : 0;
  }
  try {
    await api.updateProjectChannel(activeProject.value.id, row.id, patch);
    if (patch.preset_channel_ids !== undefined) {
      await loadProjectDetails(activeProject.value.id, { silent: true });
    }
    void refreshProjects().catch(() => {});
  } catch (err) {
    if (patch.is_selected !== undefined) {
      row.is_selected = previousSelected;
    }
    errorMsg.value = err instanceof Error ? err.message : 'Failed to update channel mapping.';
  }
}

// Presets & Fallbacks 2-column modal helpers
const presetChannelById = computed(() => {
  const map = new Map<string, PresetChannelOption>();
  for (const ch of allPresetChannels.value) {
    map.set(ch.id, ch);
  }
  return map;
});

function getModalPresetChannel(presetChannelId: string): PresetChannelOption | undefined {
  return presetChannelById.value.get(presetChannelId);
}

const modalFilteredPresetChannels = computed(() => {
  const q = modalChannelSearch.value.trim().toLowerCase();
  return allPresetChannels.value.filter((ch) => {
    if (modalPresetFilter.value && ch.preset_id !== modalPresetFilter.value) return false;
    if (!q) return true;
    return (
      ch.output_display_name.toLowerCase().includes(q) ||
      ch.output_channel_id.toLowerCase().includes(q) ||
      ch.preset_name.toLowerCase().includes(q) ||
      (ch.active_source_name?.toLowerCase().includes(q) ?? false) ||
      (ch.now_playing?.title.toLowerCase().includes(q) ?? false) ||
      (ch.now_playing?.sub_title?.toLowerCase().includes(q) ?? false)
    );
  });
});

const modalActiveWinnerIndex = computed(() =>
  modalSelectedPresetChannelIds.value.findIndex((id) => {
    const ch = getModalPresetChannel(id);
    return (ch?.active_programme_count ?? 0) > 0;
  }),
);

function openFallbacksModal(row: ProjectChannel) {
  editingFallbacksRow.value = row;
  modalPresetFilter.value = null;
  modalChannelSearch.value = '';
  modalSelectedPresetChannelIds.value = row.presets.map((p) => p.preset_channel_id);
  void loadAllPresetChannels().catch(() => {});
}

function getModalFallbackIndex(presetChannelId: string): number {
  return modalSelectedPresetChannelIds.value.indexOf(presetChannelId);
}

function toggleModalPresetChannel(ch: PresetChannelOption) {
  const idx = getModalFallbackIndex(ch.id);
  if (idx >= 0) {
    modalSelectedPresetChannelIds.value = modalSelectedPresetChannelIds.value.filter(
      (_, i) => i !== idx,
    );
  } else {
    modalSelectedPresetChannelIds.value = [...modalSelectedPresetChannelIds.value, ch.id];
  }
}

function moveModalFallback(index: number, direction: -1 | 1) {
  const target = index + direction;
  if (target < 0 || target >= modalSelectedPresetChannelIds.value.length) return;
  const next = [...modalSelectedPresetChannelIds.value];
  const [moved] = next.splice(index, 1);
  if (!moved) return;
  next.splice(target, 0, moved);
  modalSelectedPresetChannelIds.value = next;
}

function removeModalFallback(index: number) {
  modalSelectedPresetChannelIds.value = modalSelectedPresetChannelIds.value.filter(
    (_, i) => i !== index,
  );
}

async function saveModalFallbacks() {
  if (!editingFallbacksRow.value || modalSelectedPresetChannelIds.value.length === 0) return;
  savingModalFallbacks.value = true;
  try {
    await handleRowUpdate(editingFallbacksRow.value, {
      preset_channel_ids: modalSelectedPresetChannelIds.value,
    });
    editingFallbacksRow.value = null;
  } finally {
    savingModalFallbacks.value = false;
  }
}

async function handleBulkSelect(selectAll: boolean) {
  if (!activeProject.value) return;
  errorMsg.value = null;
  const scopedIds = hasActiveFilter.value
    ? filteredProjectChannels.value.map((c) => c.id)
    : undefined;
  if (scopedIds && scopedIds.length === 0) return;

  const scopedSet = scopedIds ? new Set(scopedIds) : null;
  const previousStates = new Map<string, number>();
  for (const ch of projectChannels.value) {
    if (!scopedSet || scopedSet.has(ch.id)) {
      previousStates.set(ch.id, ch.is_selected);
      ch.is_selected = selectAll ? 1 : 0;
    }
  }

  try {
    await api.bulkSelectProjectChannels(activeProject.value.id, selectAll, scopedIds);
    void refreshProjects().catch(() => {});
  } catch (err) {
    for (const ch of projectChannels.value) {
      const prev = previousStates.get(ch.id);
      if (prev !== undefined) ch.is_selected = prev;
    }
    errorMsg.value = err instanceof Error ? err.message : 'Failed to update channel selection.';
  }
}

async function handleRemoveRow(row: ProjectChannel) {
  if (!activeProject.value) return;
  errorMsg.value = null;
  const previousChannels = projectChannels.value;
  projectChannels.value = projectChannels.value.filter((c) => c.id !== row.id);
  try {
    await api.removeProjectChannel(activeProject.value.id, row.id);
    void Promise.all([
      loadProjectDetails(activeProject.value.id, { silent: true }),
      refreshProjects(),
    ]).catch(() => {});
  } catch (err) {
    projectChannels.value = previousChannels;
    errorMsg.value = err instanceof Error ? err.message : 'Failed to remove channel.';
  }
}

// Add Channels from Presets modal helpers
const filteredPickerChannels = computed(() => {
  const q = pickerSearch.value.trim().toLowerCase();
  return allPresetChannels.value.filter((ch) => {
    if (pickerPresetFilter.value && ch.preset_id !== pickerPresetFilter.value) return false;
    if (!q) return true;
    return (
      ch.output_display_name.toLowerCase().includes(q) ||
      ch.output_channel_id.toLowerCase().includes(q) ||
      ch.preset_name.toLowerCase().includes(q) ||
      (ch.active_source_name?.toLowerCase().includes(q) ?? false)
    );
  });
});

function isPickerSelected(ch: PresetChannelOption): boolean {
  return pickerSelectedOrder.value.includes(ch.id);
}

function pickerOrderIndex(ch: PresetChannelOption): number {
  return pickerSelectedOrder.value.indexOf(ch.id);
}

function togglePickerChannel(ch: PresetChannelOption) {
  if (pickerSelectedOrder.value.includes(ch.id)) {
    pickerSelectedOrder.value = pickerSelectedOrder.value.filter((item) => item !== ch.id);
  } else {
    pickerSelectedOrder.value = [...pickerSelectedOrder.value, ch.id];
  }
}

function selectAllFilteredInPicker() {
  const existing = new Set(pickerSelectedOrder.value);
  const additions: string[] = [];
  for (const ch of filteredPickerChannels.value) {
    if (!existing.has(ch.id)) {
      additions.push(ch.id);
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
  pickerPresetFilter.value = null;
  showAddChannelsModal.value = true;
  void loadAllPresetChannels().catch(() => {});
}

async function confirmAddPickerChannels() {
  if (!activeProject.value || pickerSelectedOrder.value.length === 0) return;
  addingChannels.value = true;
  errorMsg.value = null;

  try {
    const picked = pickerSelectedOrder.value
      .map((id) => presetChannelById.value.get(id))
      .filter((c): c is PresetChannelOption => Boolean(c));

    const items: Array<{
      output_channel_id: string;
      output_display_name: string;
      output_icon_url?: string | null;
      preset_channel_ids: string[];
      is_selected: boolean;
    }> = [];

    if (groupByXmlId.value) {
      const grouped = new Map<string, PresetChannelOption[]>();
      for (const ch of picked) {
        const key = ch.output_channel_id.trim().toLowerCase();
        const list = grouped.get(key) ?? [];
        list.push(ch);
        grouped.set(key, list);
      }
      for (const group of grouped.values()) {
        const first = group[0];
        if (!first) continue;
        items.push({
          output_channel_id: first.output_channel_id,
          output_display_name: first.output_display_name,
          output_icon_url: first.output_icon_url,
          preset_channel_ids: group.map((c) => c.id),
          is_selected: true,
        });
      }
    } else {
      for (const ch of picked) {
        items.push({
          output_channel_id: ch.output_channel_id,
          output_display_name: ch.output_display_name,
          output_icon_url: ch.output_icon_url,
          preset_channel_ids: [ch.id],
          is_selected: true,
        });
      }
    }

    const res = await api.addProjectChannels(activeProject.value.id, items);
    showAddChannelsModal.value = false;
    feedbackMsg.value = `Added ${res.added} ${res.added === 1 ? 'channel' : 'channels'} to "${activeProject.value.name}".`;
    await Promise.all([
      loadProjectDetails(activeProject.value.id, { silent: true }),
      refreshProjects(),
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
    <!-- Project Selector & Actions Bar -->
    <section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div class="flex flex-wrap items-center gap-2">
        <NuxtLink
          to="/projects"
          class="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
        >
          <ArrowLeft class="w-3.5 h-3.5" />
          <span>All Projects</span>
        </NuxtLink>

        <label for="project-select" class="text-xs font-semibold text-slate-700 dark:text-slate-300 ml-1 mr-1">
          Active Project
        </label>
        <select
          id="project-select"
          :value="activeProject?.slug ?? projectId ?? ''"
          class="px-3 py-2 text-sm font-medium bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 min-w-[220px] focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
          @change="handleSwitchProject"
        >
          <option v-if="projects.length === 0" value="">No projects created</option>
          <option v-for="p in projects" :key="p.id" :value="p.slug">
            {{ p.name }} ({{ p.selected_channels }}/{{ p.total_channels }} selected)
          </option>
        </select>

        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors whitespace-nowrap shrink-0"
          @click="openCreateModal"
        >
          <Plus class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span>New Project</span>
        </button>

        <button
          v-if="activeProject"
          type="button"
          :disabled="duplicatingProject"
          class="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          @click="handleDuplicateProject"
        >
          <Copy class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span>{{ duplicatingProject ? 'Duplicating...' : 'Duplicate' }}</span>
        </button>
      </div>

      <div v-if="activeProject" class="flex flex-wrap items-center gap-2 shrink-0">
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
          :disabled="allPresetChannels.length === 0"
          class="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          @click="openAddChannelsModal"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>Add Channels</span>
        </button>
        <NuxtLink
          :to="`/export/${activeProject.slug}`"
          class="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
        >
          <Download class="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
          <span>Export XML / GZ</span>
        </NuxtLink>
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
      class="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-sm text-emerald-900 dark:text-emerald-200"
    >
      {{ feedbackMsg }}
    </div>

    <!-- Not Found State -->
    <div
      v-if="notFound"
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-6 py-12 text-center"
    >
      <FolderKanban class="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
      <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Project not found</h3>
      <p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
        The requested project does not exist or may have been deleted.
      </p>
      <NuxtLink
        to="/projects"
        class="mt-4 inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
      >
        Back to All Projects
      </NuxtLink>
    </div>

    <!-- Active Project Workspace -->
    <section
      v-else-if="activeProject"
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      <!-- Project Header & Bulk Controls -->
      <div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div v-if="!isEditingHeader" class="min-w-0">
          <div class="flex items-center gap-3">
            <h2 class="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">{{ activeProject.name }}</h2>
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
              @click="handleDeleteProject"
            >
              Delete
            </button>
          </div>
          <p v-if="activeProject.description" class="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {{ activeProject.description }}
          </p>
          <p v-else class="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Preset fallbacks are evaluated top-to-bottom per channel and exported under this
            project's custom Channel IDs.
          </p>
        </div>

        <form
          v-else
          class="flex flex-wrap items-center gap-2 flex-1"
          @submit.prevent="handleSaveProjectMeta"
        >
          <input
            v-model="editingProjectName"
            type="text"
            required
            class="px-2.5 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
            placeholder="Project name"
          />
          <input
            v-model="editingProjectDesc"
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
            {{ selectedCount }}/{{ projectChannels.length }} channels selected ·
            {{ formatNumber(totalEffectiveProgrammes) }} programmes
          </div>
          <div v-if="projectChannels.length > 0" class="flex items-center gap-1.5">
            <button
              type="button"
              :disabled="hasActiveFilter && filteredProjectChannels.length === 0"
              class="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 whitespace-nowrap disabled:opacity-50"
              @click="handleBulkSelect(true)"
            >
              {{ hasActiveFilter ? 'Select Filtered' : 'Select All' }}
            </button>
            <button
              type="button"
              :disabled="hasActiveFilter && filteredProjectChannels.length === 0"
              class="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 whitespace-nowrap disabled:opacity-50"
              @click="handleBulkSelect(false)"
            >
              {{ hasActiveFilter ? 'Deselect Filtered' : 'Deselect All' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Channel Name Filter Bar -->
      <div
        v-if="!loadingProjectChannels && projectChannels.length > 0"
        class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div class="relative flex-1 max-w-md">
          <Search class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            v-model="channelFilter"
            type="text"
            aria-label="Filter project channels by name"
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

        <div class="flex flex-wrap items-center gap-3 shrink-0">
          <div class="inline-flex items-center gap-1.5">
            <label
              for="project-channel-sort-select"
              class="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
            >
              Sort by
            </label>
            <select
              id="project-channel-sort-select"
              :value="sortKey"
              class="px-2 py-1 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
              @change="handleSortKeyChange"
            >
              <option value="order">Default Order</option>
              <option value="name">Channel Name</option>
              <option value="presets">Presets Assigned</option>
              <option value="export">Export</option>
            </select>
            <button
              v-if="sortKey !== 'order'"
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

          <div class="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
            <template v-if="hasActiveFilter">
              Showing {{ filteredProjectChannels.length }} of {{ projectChannels.length }} channels
            </template>
            <template v-else>
              {{ projectChannels.length }} {{ projectChannels.length === 1 ? 'channel' : 'channels' }}
            </template>
          </div>
        </div>
      </div>

      <div v-if="loadingProjectChannels" class="p-6 space-y-2.5">
        <div class="h-12 bg-slate-100 dark:bg-slate-800 rounded animate-pulse"></div>
        <div class="h-12 bg-slate-100 dark:bg-slate-800 rounded animate-pulse"></div>
      </div>

      <div v-else-if="projectChannels.length === 0" class="px-6 py-12 text-center">
        <p class="text-sm text-slate-600 dark:text-slate-400">
          This project has no channels yet. Invoke channels from your Channel Presets and assign
          custom output Channel IDs.
        </p>
        <div class="mt-4 flex items-center justify-center gap-3">
          <button
            type="button"
            :disabled="allPresetChannels.length === 0"
            class="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50"
            @click="openAddChannelsModal"
          >
            <Plus class="w-4 h-4" />
            <span>Add Channels from Presets</span>
          </button>
          <NuxtLink
            v-if="allPresetChannels.length === 0"
            to="/presets"
            class="inline-flex items-center px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
          >
            Configure Presets First
          </NuxtLink>
        </div>
      </div>

      <div v-else-if="filteredProjectChannels.length === 0" class="px-6 py-12 text-center">
        <p class="text-sm text-slate-600 dark:text-slate-400">
          No project channels match "<span class="font-medium text-slate-900 dark:text-slate-100">{{ channelFilter.trim() }}</span>".
        </p>
        <button
          type="button"
          class="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
          @click="channelFilter = ''"
        >
          Clear Filter
        </button>
      </div>

      <!-- Channel Mapping Table with Preset Fallbacks -->
      <div v-else class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-400">
              <th class="py-2.5 px-3 w-20 text-center" :aria-sort="getAriaSort('export')">
                <button
                  type="button"
                  class="inline-flex items-center justify-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                  @click="toggleSort('export')"
                >
                  <span>Export</span>
                  <ArrowUp v-if="sortKey === 'export' && sortDirection === 'asc'" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <ArrowDown v-else-if="sortKey === 'export' && sortDirection === 'desc'" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <ArrowUpDown v-else class="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                </button>
              </th>
              <th class="py-2.5 px-3 w-56" :aria-sort="getAriaSort('name')">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                  @click="toggleSort('name')"
                >
                  <span>Output Channel</span>
                  <ArrowUp v-if="sortKey === 'name' && sortDirection === 'asc'" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <ArrowDown v-else-if="sortKey === 'name' && sortDirection === 'desc'" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <ArrowUpDown v-else class="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                </button>
              </th>
              <th class="py-2.5 px-3">Currently Playing</th>
              <th class="py-2.5 px-3 w-44" :aria-sort="getAriaSort('presets')">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                  @click="toggleSort('presets')"
                >
                  <span>Preset Fallbacks</span>
                  <ArrowUp v-if="sortKey === 'presets' && sortDirection === 'asc'" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <ArrowDown v-else-if="sortKey === 'presets' && sortDirection === 'desc'" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <ArrowUpDown v-else class="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                </button>
              </th>
              <th class="py-2.5 px-3 text-right w-36">Resolved</th>
              <th class="py-2.5 px-3 text-right w-12"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-slate-800 text-sm align-top">
            <tr
              v-for="row in sortedProjectChannels"
              :key="row.id"
              class="transition-colors"
              :class="
                row.is_selected === 1
                  ? 'bg-white dark:bg-slate-900 hover:bg-slate-50/40 dark:hover:bg-slate-800/40'
                  : 'bg-slate-50/50 dark:bg-slate-950/50 text-slate-500 dark:text-slate-400'
              "
            >
              <!-- Export Toggle -->
              <td class="py-3.5 px-3 text-center">
                <button
                  type="button"
                  class="p-1 text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                  :title="row.is_selected === 1 ? 'Included in export' : 'Excluded from export'"
                  @click="handleRowUpdate(row, { is_selected: row.is_selected !== 1 })"
                >
                  <CheckSquare v-if="row.is_selected === 1" class="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <Square v-else class="w-4 h-4 text-slate-400 dark:text-slate-500" />
                </button>
              </td>

              <!-- Output Name & Custom Channel ID -->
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
                  <template v-if="row.presets.length === 0">No presets mapped</template>
                  <template v-else-if="row.active_programme_count === 0">No EPG programmes</template>
                  <template v-else>Nothing airing right now</template>
                </div>
              </td>

              <!-- Preset Fallback Count & Modal Trigger -->
              <td class="py-3.5 px-3 whitespace-nowrap">
                <div class="flex flex-col items-start gap-1.5">
                  <span class="font-mono text-xs font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                    {{ row.presets.length }} {{ row.presets.length === 1 ? 'fallback' : 'fallbacks' }}
                  </span>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
                    @click="openFallbacksModal(row)"
                  >
                    <SlidersHorizontal class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>Edit Fallbacks</span>
                  </button>
                </div>
              </td>

              <!-- Resolved Active Preset & Source -->
              <td class="py-3.5 px-3 text-right whitespace-nowrap">
                <div class="font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums font-medium">
                  {{ row.active_programme_count }} progs
                </div>
                <div
                  v-if="row.active_preset_name"
                  class="text-xs text-slate-700 dark:text-slate-300 truncate max-w-[140px] ml-auto mt-0.5"
                  :title="row.active_preset_name"
                >
                  {{ row.active_preset_name }}
                </div>
                <div
                  v-if="row.active_source_name"
                  class="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px] ml-auto"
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
                  title="Remove channel from project"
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

    <CreateProjectModal
      :open="showCreateModal"
      :creating="creatingProject"
      :error="createModalError"
      @close="showCreateModal = false"
      @submit="handleCreateProject"
    />

    <UpdateProjectXmlModal
      v-if="activeProject"
      :open="showUpdateXmlModal"
      :project-id="activeProject.id"
      :project-name="activeProject.name"
      @close="showUpdateXmlModal = false"
      @updated="handleXmlUpdated"
    />

    <!-- Add Channels from Presets Modal -->
    <div
      v-if="showAddChannelsModal"
      class="fixed inset-0 z-50 bg-slate-900/40 dark:bg-black/65 flex items-center justify-center p-4"
      @click.self="showAddChannelsModal = false"
    >
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-3xl max-h-[82vh] flex flex-col shadow-lg overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100">Add Channels from Presets</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Select preset channels in the order you want them prioritized. Matching Channel IDs
              can be grouped automatically into a single fallback stack.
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
                placeholder="Filter by channel name, XML ID, or preset..."
                class="w-full pl-9 pr-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
              />
            </div>
            <select
              v-model="pickerPresetFilter"
              class="px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
            >
              <option :value="null">All Presets</option>
              <option v-for="p in presets" :key="p.id" :value="p.id">
                {{ p.name }}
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
            <span>Group matching Channel IDs into one project channel with ordered preset fallbacks</span>
          </label>
        </div>

        <div class="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
          <div v-if="filteredPickerChannels.length === 0" class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No matching preset channels available.
          </div>
          <label
            v-for="ch in filteredPickerChannels"
            :key="ch.id"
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
                <div class="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{{ ch.output_display_name }}</div>
                <div class="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                  <span class="font-mono">{{ ch.output_channel_id }}</span>
                  <span aria-hidden="true">·</span>
                  <span class="text-slate-700 dark:text-slate-300 font-medium">{{ ch.preset_name }}</span>
                  <template v-if="ch.active_source_name">
                    <span aria-hidden="true">·</span>
                    <span>{{ ch.active_source_name }}</span>
                  </template>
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
              {{ ch.active_programme_count }} programmes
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

    <!-- Select Presets & Fallbacks Modal (2 Columns) -->
    <div
      v-if="editingFallbacksRow"
      class="fixed inset-0 z-50 bg-slate-900/40 dark:bg-black/65 flex items-center justify-center p-4"
      @click.self="editingFallbacksRow = null"
    >
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-5xl max-h-[85vh] flex flex-col shadow-lg overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div class="min-w-0">
            <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              Presets &amp; Fallbacks — {{ editingFallbacksRow.output_display_name }}
            </h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Check channels from any Preset on the left to include in the fallback stack for
              <span class="font-mono text-slate-700 dark:text-slate-300">{{ editingFallbacksRow.output_channel_id }}</span>.
              The first preset channel in priority order on the right with programmes available is exported.
            </p>
          </div>
          <button
            type="button"
            class="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
            @click="editingFallbacksRow = null"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- 2-Column Body: Available Preset Channels (Left) & Selected Fallbacks (Right) -->
        <div class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-y-auto lg:overflow-hidden">
          <!-- Left Column: Available Preset Channels -->
          <div class="flex flex-col min-h-[280px] lg:min-h-0">
            <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
              <div class="flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Available Preset Channels ({{ modalFilteredPresetChannels.length }})
                </span>
              </div>
              <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div class="relative flex-1">
                  <Search class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    v-model="modalChannelSearch"
                    type="text"
                    placeholder="Filter by name, ID, preset, or now playing..."
                    class="w-full pl-9 pr-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
                  />
                </div>
                <select
                  v-model="modalPresetFilter"
                  class="px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                >
                  <option :value="null">All Presets</option>
                  <option v-for="p in presets" :key="p.id" :value="p.id">
                    {{ p.name }}
                  </option>
                </select>
              </div>
            </div>

            <div class="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
              <div
                v-if="modalFilteredPresetChannels.length === 0"
                class="p-8 text-center text-sm text-slate-500 dark:text-slate-400"
              >
                {{
                  allPresetChannels.length === 0
                    ? 'No preset channels yet. Configure channels in Channel Presets first.'
                    : 'No preset channels match your filter.'
                }}
              </div>
              <label
                v-for="ch in modalFilteredPresetChannels"
                :key="ch.id"
                class="flex items-start justify-between gap-3 px-5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
              >
                <div class="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    :checked="getModalFallbackIndex(ch.id) >= 0"
                    class="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-blue-600 focus:ring-blue-600 shrink-0"
                    @change="toggleModalPresetChannel(ch)"
                  />
                  <div class="min-w-0 space-y-0.5">
                    <div class="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{{ ch.output_display_name }}</div>
                    <div class="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                      <span class="font-medium text-slate-700 dark:text-slate-300">{{ ch.preset_name }}</span>
                      <span aria-hidden="true">·</span>
                      <span class="font-mono">{{ ch.output_channel_id }}</span>
                      <template v-if="ch.active_source_name">
                        <span aria-hidden="true">·</span>
                        <span>{{ ch.active_source_name }}</span>
                      </template>
                      <span
                        v-if="getModalFallbackIndex(ch.id) >= 0"
                        class="font-mono text-blue-600 dark:text-blue-400"
                      >
                        · Priority #{{ getModalFallbackIndex(ch.id) + 1 }}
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
                      {{ ch.active_programme_count === 0 ? 'No EPG programmes' : 'Nothing airing right now' }}
                    </div>
                  </div>
                </div>
                <span class="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums shrink-0 pt-0.5">
                  {{ ch.active_programme_count }} progs
                </span>
              </label>
            </div>
          </div>

          <!-- Right Column: Selected Preset Fallbacks -->
          <div class="flex flex-col min-h-[240px] lg:min-h-0 bg-slate-50/70 dark:bg-slate-800/40">
            <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Selected Fallbacks ({{ modalSelectedPresetChannelIds.length }})
              </span>
              <span v-if="modalSelectedPresetChannelIds.length === 0" class="text-xs text-red-600 dark:text-red-400">
                Select at least one preset channel on the left
              </span>
            </div>

            <div class="flex-1 overflow-y-auto p-4 space-y-2">
              <div
                v-if="modalSelectedPresetChannelIds.length === 0"
                class="py-8 text-center text-xs text-slate-500 dark:text-slate-400"
              >
                No preset fallbacks selected yet. Check preset channels on the left to add them here.
              </div>
              <div
                v-for="(pcId, idx) in modalSelectedPresetChannelIds"
                :key="pcId"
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
                      {{ getModalPresetChannel(pcId)?.preset_name ?? 'Preset' }}
                    </span>
                    <span class="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                    <span class="text-slate-700 dark:text-slate-300 truncate">
                      {{ getModalPresetChannel(pcId)?.output_display_name ?? pcId }}
                    </span>
                    <span class="font-mono text-slate-400 dark:text-slate-500 truncate hidden sm:inline">
                      {{ getModalPresetChannel(pcId)?.output_channel_id }}
                    </span>
                  </div>

                  <div class="flex items-center gap-2 shrink-0">
                    <span class="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {{ getModalPresetChannel(pcId)?.active_programme_count ?? 0 }}
                      progs
                    </span>
                    <span
                      class="w-14 text-right font-medium"
                      :class="
                        idx === modalActiveWinnerIndex
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : (getModalPresetChannel(pcId)?.active_programme_count ?? 0) === 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-400 dark:text-slate-500'
                      "
                    >
                      {{
                        idx === modalActiveWinnerIndex
                          ? 'Active'
                          : (getModalPresetChannel(pcId)?.active_programme_count ?? 0) === 0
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
                        @click="moveModalFallback(idx, -1)"
                      >
                        <ArrowUp class="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        :disabled="idx === modalSelectedPresetChannelIds.length - 1"
                        class="p-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-30"
                        title="Move down"
                        @click="moveModalFallback(idx, 1)"
                      >
                        <ArrowDown class="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        class="p-0.5 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                        title="Remove"
                        @click="removeModalFallback(idx)"
                      >
                        <X class="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <div class="pl-6 space-y-0.5 min-w-0">
                  <div
                    v-if="getModalPresetChannel(pcId)?.active_source_name"
                    class="text-[11px] text-slate-500 dark:text-slate-400"
                  >
                    Source: {{ getModalPresetChannel(pcId)!.active_source_name }}
                    ({{ getModalPresetChannel(pcId)!.sources_count }}
                    {{ getModalPresetChannel(pcId)!.sources_count === 1 ? 'source' : 'sources' }})
                  </div>
                  <template v-if="getModalPresetChannel(pcId)?.now_playing">
                    <div class="flex items-center gap-2 min-w-0">
                      <span
                        class="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                        aria-hidden="true"
                      ></span>
                      <span class="text-slate-800 dark:text-slate-200 font-medium truncate">
                        {{ getModalPresetChannel(pcId)!.now_playing!.title }}
                      </span>
                      <span class="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {{
                          formatProgrammeTimeRange(
                            getModalPresetChannel(pcId)!.now_playing!.start_iso,
                            getModalPresetChannel(pcId)!.now_playing!.stop_iso,
                            getModalPresetChannel(pcId)!.now_playing!.start_time,
                            getModalPresetChannel(pcId)!.now_playing!.stop_time,
                            isHydrated,
                          )
                        }}
                      </span>
                    </div>
                    <p
                      v-if="getModalPresetChannel(pcId)!.now_playing!.sub_title"
                      class="pl-3.5 text-[11px] text-slate-600 dark:text-slate-300 truncate"
                    >
                      {{ getModalPresetChannel(pcId)!.now_playing!.sub_title }}
                    </p>
                    <p
                      v-if="getModalPresetChannel(pcId)!.now_playing!.description"
                      class="pl-3.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2"
                    >
                      {{ getModalPresetChannel(pcId)!.now_playing!.description }}
                    </p>
                  </template>
                  <span v-else class="text-[11px] text-slate-400 dark:text-slate-500">
                    {{
                      (getModalPresetChannel(pcId)?.active_programme_count ?? 0) === 0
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
            {{ modalSelectedPresetChannelIds.length }} selected
          </span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70"
              @click="editingFallbacksRow = null"
            >
              Cancel
            </button>
            <button
              type="button"
              :disabled="modalSelectedPresetChannelIds.length === 0 || savingModalFallbacks"
              class="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
              @click="saveModalFallbacks"
            >
              {{ savingModalFallbacks ? 'Saving...' : 'Save Fallbacks' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
