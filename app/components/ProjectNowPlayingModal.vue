<script setup lang="ts">
import { ArrowRight, Loader2, Radio, RefreshCw, Search, X } from 'lucide-vue-next';
import type { Project, ProjectChannel } from '~/types/epg';
import { formatProgrammeTimeRange, useHydrated } from '~/utils/format';

const props = defineProps<{
  open: boolean;
  project: Project | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const api = useApi();
const isHydrated = useHydrated();

const channels = ref<ProjectChannel[]>([]);
const loading = ref(false);
const errorMsg = ref<string | null>(null);
const searchQuery = ref('');
const selectedOnly = ref(true);
let fetchSequence = 0;

async function loadNowPlaying() {
  if (!props.open || !props.project) return;
  const seq = ++fetchSequence;
  loading.value = true;
  errorMsg.value = null;

  try {
    const res = await api.getProjectChannels(props.project.slug);
    if (seq !== fetchSequence) return;
    channels.value = res.channels;
  } catch (err) {
    if (seq !== fetchSequence) return;
    channels.value = [];
    errorMsg.value = err instanceof Error ? err.message : 'Failed to load live schedule preview.';
  } finally {
    if (seq === fetchSequence) {
      loading.value = false;
    }
  }
}

watch(
  () => [props.open, props.project?.id] as const,
  ([isOpen]) => {
    if (isOpen && props.project) {
      searchQuery.value = '';
      selectedOnly.value = true;
      loadNowPlaying();
    } else if (!isOpen) {
      fetchSequence++;
      channels.value = [];
      errorMsg.value = null;
      loading.value = false;
    }
  },
  { immediate: true },
);

const scopedChannels = computed(() =>
  selectedOnly.value ? channels.value.filter((ch) => ch.is_selected === 1) : channels.value,
);

const filteredChannels = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return scopedChannels.value;
  return scopedChannels.value.filter(
    (ch) =>
      ch.output_display_name.toLowerCase().includes(q) ||
      ch.output_channel_id.toLowerCase().includes(q) ||
      (ch.active_preset_name?.toLowerCase().includes(q) ?? false) ||
      (ch.active_source_name?.toLowerCase().includes(q) ?? false) ||
      (ch.now_playing?.title.toLowerCase().includes(q) ?? false) ||
      (ch.now_playing?.sub_title?.toLowerCase().includes(q) ?? false),
  );
});

const liveCount = computed(
  () => scopedChannels.value.filter((ch) => ch.now_playing !== null).length,
);
</script>

<template>
  <div
    v-if="open && project"
    class="fixed inset-0 z-50 bg-slate-900/40 dark:bg-black/65 flex items-center justify-center p-4"
    @click.self="emit('close')"
  >
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-3xl max-h-[85vh] flex flex-col shadow-lg overflow-hidden">
      <!-- Header -->
      <div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <Radio class="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              Now Playing — {{ project.name }}
            </h3>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live programme preview resolved across each channel's fallback presets and active source.
          </p>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            :disabled="loading"
            class="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
            title="Refresh live schedule"
            aria-label="Refresh live schedule"
            @click="loadNowPlaying"
          >
            <RefreshCw class="w-4 h-4" :class="loading ? 'animate-spin' : ''" />
          </button>
          <button
            type="button"
            class="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="Close modal"
            @click="emit('close')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
      </div>

      <!-- Filter Bar -->
      <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="relative flex-1">
          <Search class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Filter by channel, preset, or currently playing title..."
            class="w-full pl-9 pr-8 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
          />
          <button
            v-if="searchQuery.trim().length > 0"
            type="button"
            class="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 absolute right-1.5 top-1/2 -translate-y-1/2 rounded"
            aria-label="Clear search"
            @click="searchQuery = ''"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <label class="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer shrink-0">
          <input
            v-model="selectedOnly"
            type="checkbox"
            class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-blue-600 focus:ring-blue-600"
          />
          <span>Selected for export only</span>
        </label>
      </div>

      <!-- Body -->
      <div class="flex-1 overflow-y-auto">
        <div v-if="loading && channels.length === 0" class="p-8 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 class="w-4 h-4 animate-spin" />
          <span>Loading live programmes...</span>
        </div>

        <div
          v-else-if="errorMsg"
          class="m-5 p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 text-sm text-red-800 dark:text-red-200"
        >
          {{ errorMsg }}
        </div>

        <div
          v-else-if="channels.length === 0"
          class="p-8 text-center text-sm text-slate-500 dark:text-slate-400"
        >
          This project does not have any channels yet.
        </div>

        <div
          v-else-if="filteredChannels.length === 0"
          class="p-8 text-center text-sm text-slate-500 dark:text-slate-400"
        >
          {{
            selectedOnly && scopedChannels.length === 0
              ? 'No channels are selected for export in this project.'
              : 'No channels match your filter.'
          }}
        </div>

        <div v-else class="divide-y divide-slate-200 dark:divide-slate-800">
          <div
            v-for="ch in filteredChannels"
            :key="ch.id"
            class="px-5 py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
          >
            <div class="min-w-0 sm:w-56 shrink-0">
              <div class="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {{ ch.output_display_name }}
              </div>
              <div class="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate mt-0.5">
                <span class="font-mono truncate">{{ ch.output_channel_id }}</span>
                <template v-if="ch.active_preset_name">
                  <span aria-hidden="true">·</span>
                  <span class="truncate">{{ ch.active_preset_name }}</span>
                </template>
              </div>
            </div>

            <div class="min-w-0 flex-1">
              <div v-if="ch.now_playing" class="flex items-start gap-2">
                <span
                  class="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0"
                  aria-hidden="true"
                ></span>
                <div class="min-w-0">
                  <div class="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                    {{ ch.now_playing.title }}
                  </div>
                  <div
                    v-if="ch.now_playing.sub_title"
                    class="text-xs text-slate-600 dark:text-slate-300 truncate"
                  >
                    {{ ch.now_playing.sub_title }}
                  </div>
                  <div class="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {{
                      formatProgrammeTimeRange(
                        ch.now_playing.start_iso,
                        ch.now_playing.stop_iso,
                        ch.now_playing.start_time,
                        ch.now_playing.stop_time,
                        isHydrated,
                      )
                    }}
                  </div>
                </div>
              </div>
              <div v-else class="text-xs text-slate-400 dark:text-slate-500">
                <template v-if="ch.presets.length === 0">No presets mapped</template>
                <template v-else-if="ch.active_programme_count === 0">No EPG programmes</template>
                <template v-else>Nothing airing right now</template>
              </div>
            </div>

            <div class="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0 sm:text-right">
              {{ ch.presets.length }} {{ ch.presets.length === 1 ? 'preset' : 'presets' }}
            </div>
          </div>
        </div>
      </div>

      <!-- Footer -->
      <div class="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 bg-white dark:bg-slate-900">
        <span class="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
          {{ liveCount }} airing now · {{ scopedChannels.length }} channels
        </span>
        <div class="flex items-center gap-2">
          <NuxtLink
            :to="`/projects/${project.slug}`"
            class="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
            @click="emit('close')"
          >
            <span>Configure Project</span>
            <ArrowRight class="w-3.5 h-3.5" />
          </NuxtLink>
          <button
            type="button"
            class="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
            @click="emit('close')"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
