<script setup lang="ts">
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  SlidersHorizontal,
} from 'lucide-vue-next';
import type { ExportPreview, Project } from '~/types/epg';
import { formatNumber } from '~/utils/format';

definePageMeta({ auth: true });

const api = useApi();
const route = useRoute();
const { user } = useUserSession();
const { projects } = useWorkspaceData();

const targetId = computed(() => {
  const raw = route.params.id;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
});

async function fetchProjectExport(id: string): Promise<{
  project: Project;
  totalChannelCount: number;
  selectedChannelCount: number;
  preview: ExportPreview;
}> {
  const [detail, nextPreview] = await Promise.all([
    api.getProjectChannels(id),
    api.getProjectExportPreview(id),
  ]);
  return {
    project: detail.project,
    totalChannelCount: detail.channels.length,
    selectedChannelCount: detail.channels.filter((c) => c.is_selected === 1).length,
    preview: nextPreview,
  };
}

const { data: initialExportData } = await useAsyncData(
  () => `export-target-${targetId.value ?? 'missing'}`,
  async () => {
    const id = targetId.value;
    if (!id) {
      return {
        project: null as Project | null,
        totalChannelCount: 0,
        selectedChannelCount: 0,
        preview: null as ExportPreview | null,
        notFound: true,
      };
    }
    try {
      await api.waitForPendingSaves();
      const result = await fetchProjectExport(id);
      return {
        project: result.project,
        totalChannelCount: result.totalChannelCount,
        selectedChannelCount: result.selectedChannelCount,
        preview: result.preview,
        notFound: false,
      };
    } catch {
      return {
        project: null as Project | null,
        totalChannelCount: 0,
        selectedChannelCount: 0,
        preview: null as ExportPreview | null,
        notFound: true,
      };
    }
  },
  {
    watch: [targetId],
    getCachedData: (key, nuxtApp) =>
      nuxtApp.isHydrating ? nuxtApp.payload.data[key] : undefined,
  },
);

const activeProject = ref<Project | null>(initialExportData.value?.project ?? null);
const totalChannelCount = ref(initialExportData.value?.totalChannelCount ?? 0);
const selectedChannelCount = ref(initialExportData.value?.selectedChannelCount ?? 0);
const preview = ref<ExportPreview | null>(initialExportData.value?.preview ?? null);
const loading = ref(false);
const notFound = ref(initialExportData.value?.notFound ?? false);
const copiedType = ref<'xml' | 'gz' | null>(null);

useHead(() => ({
  title: activeProject.value
    ? `Export ${activeProject.value.name} — EPG Studio`
    : 'Export XML & GZ — EPG Studio',
}));

const projectSlugOrId = computed(() => activeProject.value?.slug ?? targetId.value);
const ownerUsername = computed(() => user.value?.username?.trim().toLowerCase() ?? null);

const configureUrl = computed(() => {
  if (!activeProject.value) return '/projects';
  return `/projects/${activeProject.value.slug}`;
});

const xmlInlineUrl = computed(() => {
  if (!projectSlugOrId.value) return '#';
  return ownerUsername.value
    ? `/epg/${ownerUsername.value}/${projectSlugOrId.value}.xml`
    : `/epg/${projectSlugOrId.value}.xml`;
});

const xmlDownloadUrl = computed(() => {
  if (!projectSlugOrId.value) return '#';
  return `/api/projects/${projectSlugOrId.value}/export.xml`;
});

const xmlGzDownloadUrl = computed(() => {
  if (!projectSlugOrId.value) return '#';
  return ownerUsername.value
    ? `/epg/${ownerUsername.value}/${projectSlugOrId.value}.xml.gz`
    : `/epg/${projectSlugOrId.value}.xml.gz`;
});

const hasExportableChannels = computed(() => selectedChannelCount.value > 0);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function copyFeedUrl(type: 'xml' | 'gz') {
  if (!import.meta.client || !hasExportableChannels.value) return;
  const relative = type === 'xml' ? xmlInlineUrl.value : xmlGzDownloadUrl.value;
  const full = `${window.location.origin}${relative}`;
  await navigator.clipboard.writeText(full);
  copiedType.value = type;
  setTimeout(() => {
    copiedType.value = null;
  }, 1800);
}

function handleSwitchProject(event: Event) {
  const nextId = (event.target as HTMLSelectElement).value.trim();
  if (nextId) {
    navigateTo(`/export/${nextId}`);
  }
}

watch(initialExportData, (next) => {
  if (!next) return;
  activeProject.value = next.project;
  totalChannelCount.value = next.totalChannelCount;
  selectedChannelCount.value = next.selectedChannelCount;
  preview.value = next.preview;
  notFound.value = next.notFound;
});
</script>

<template>
  <div class="space-y-5">
    <!-- Top Project Selector & Download Actions -->
    <section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div class="flex flex-wrap items-center gap-3">
        <NuxtLink
          to="/export"
          class="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
        >
          <ArrowLeft class="w-3.5 h-3.5" />
          <span>All Exports</span>
        </NuxtLink>

        <label for="export-target-select" class="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Project
        </label>
        <select
          id="export-target-select"
          :value="activeProject?.slug ?? targetId ?? ''"
          class="px-3 py-2 text-sm font-medium bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 min-w-[240px] focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
          @change="handleSwitchProject"
        >
          <option v-if="projects.length === 0" value="">
            No projects available
          </option>
          <option v-for="p in projects" :key="p.id" :value="p.slug">
            {{ p.name }} ({{ p.selected_channels }}/{{ p.total_channels }} marked)
          </option>
        </select>
      </div>

      <div v-if="activeProject" class="flex flex-wrap items-center gap-2.5 shrink-0">
        <NuxtLink
          :to="configureUrl"
          class="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span>Configure Channels</span>
        </NuxtLink>

        <a
          :href="hasExportableChannels ? xmlInlineUrl : undefined"
          target="_blank"
          rel="noopener noreferrer"
          :aria-disabled="!hasExportableChannels"
          class="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors whitespace-nowrap shrink-0"
          :class="{ 'opacity-50 pointer-events-none': !hasExportableChannels }"
        >
          <ExternalLink class="w-4 h-4 text-slate-600 dark:text-slate-400" />
          <span>View .xml</span>
        </a>

        <a
          :href="hasExportableChannels ? xmlDownloadUrl : undefined"
          :aria-disabled="!hasExportableChannels"
          class="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors whitespace-nowrap shrink-0"
          :class="{ 'opacity-50 pointer-events-none': !hasExportableChannels }"
        >
          <FileCode2 class="w-4 h-4 text-slate-600 dark:text-slate-400" />
          <span>Download .xml</span>
        </a>

        <a
          :href="hasExportableChannels ? xmlGzDownloadUrl : undefined"
          :aria-disabled="!hasExportableChannels"
          class="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          :class="{ 'opacity-50 pointer-events-none': !hasExportableChannels }"
        >
          <Download class="w-4 h-4" />
          <span>Download .xml.gz</span>
        </a>
      </div>
    </section>

    <div
      v-if="notFound"
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-6 py-12 text-center"
    >
      <FileArchive class="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
      <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Project not found</h3>
      <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
        Only projects can be exported here, and the requested project was not found.
      </p>
      <NuxtLink
        to="/projects"
        class="mt-4 inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
      >
        View All Projects
      </NuxtLink>
    </div>

    <template v-else-if="activeProject">
      <!-- Summary Strip -->
      <section
        v-if="preview"
        class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800"
      >
        <div class="p-4">
          <div class="text-xs text-slate-500 dark:text-slate-400">Channels Exported</div>
          <div class="text-xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
            {{ preview.channelCount }} / {{ totalChannelCount }}
          </div>
          <div
            v-if="preview.channelCount < selectedChannelCount"
            class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5"
          >
            {{ selectedChannelCount - preview.channelCount }} marked skipped (no future programmes)
          </div>
        </div>
        <div class="p-4">
          <div class="text-xs text-slate-500 dark:text-slate-400">Exported Programmes</div>
          <div class="text-xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
            {{ formatNumber(preview.programmeCount) }}
          </div>
        </div>
        <div class="p-4">
          <div class="text-xs text-slate-500 dark:text-slate-400">Uncompressed .xml</div>
          <div class="text-xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
            {{ formatBytes(preview.xmlBytes) }}
          </div>
        </div>
        <div class="p-4">
          <div class="text-xs text-slate-500 dark:text-slate-400">Gzipped .xml.gz</div>
          <div class="text-xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
            {{ formatBytes(preview.gzBytes) }}
          </div>
        </div>
      </section>

      <!-- Empty Marked Channels Callout -->
      <div
        v-if="!loading && !hasExportableChannels"
        class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-6 py-10 text-center"
      >
        <FileCode2 class="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2.5" />
        <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">
          No channels marked for export
        </h3>
        <p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
          Mark one or more channels for export to include them in the generated XMLTV and Gzip
          feeds.
        </p>
        <NuxtLink
          :to="configureUrl"
          class="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
        >
          <SlidersHorizontal class="w-3.5 h-3.5" />
          <span>Configure Channels</span>
        </NuxtLink>
      </div>

      <!-- Live XML Output & Feed URLs -->
      <section
        v-else
        class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col max-h-[640px]"
      >
        <div class="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2">
            <h3 class="text-xs font-semibold text-slate-700 dark:text-slate-300">XMLTV Output Preview</h3>
            <span v-if="preview" class="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {{ preview.totalLines }} lines
            </span>
          </div>

          <div class="flex items-center gap-2">
            <button
              type="button"
              :disabled="!hasExportableChannels"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 disabled:opacity-50"
              @click="copyFeedUrl('xml')"
            >
              <Check v-if="copiedType === 'xml'" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <Copy v-else class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>{{ copiedType === 'xml' ? 'Copied .xml URL' : 'Copy .xml URL' }}</span>
            </button>
            <button
              type="button"
              :disabled="!hasExportableChannels"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 disabled:opacity-50"
              @click="copyFeedUrl('gz')"
            >
              <Check v-if="copiedType === 'gz'" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <Copy v-else class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>{{ copiedType === 'gz' ? 'Copied .xml.gz URL' : 'Copy .xml.gz URL' }}</span>
            </button>
          </div>
        </div>

        <div class="flex-1 overflow-auto bg-slate-950 text-slate-100 p-4">
          <div v-if="loading" class="text-xs font-mono text-slate-400">
            Generating XMLTV preview...
          </div>
          <pre v-else-if="preview" class="text-xs leading-relaxed font-mono whitespace-pre">{{ preview.xmlPreview }}</pre>
          <p
            v-if="preview?.truncated"
            class="mt-3 pt-3 border-t border-slate-800 text-xs font-mono text-slate-400"
          >
            Preview truncated at 120 lines ({{ preview.totalLines }} total lines). Use Download .xml or .xml.gz for the complete schedule.
          </p>
        </div>
      </section>
    </template>
  </div>
</template>
