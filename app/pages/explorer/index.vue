<script setup lang="ts">
import { CalendarClock, Plus, Search, Tv } from 'lucide-vue-next';
import type { Channel, Programme } from '~/types/epg';
import { formatProgrammeTimeRange, useHydrated } from '~/utils/format';

definePageMeta({ auth: true });
useHead({ title: 'Channel Explorer — EPG Studio' });

const api = useApi();
const route = useRoute();
const router = useRouter();
const { sources, presets, refreshPresets } = useWorkspaceData();
const isHydrated = useHydrated();

function parseSourceQuery(val: unknown): string | null {
  return typeof val === 'string' && val.trim() ? val.trim() : null;
}

const initialSourceId = parseSourceQuery(route.query.sourceId);
const initialSearchQuery = typeof route.query.q === 'string' ? route.query.q : '';
const initialChannelXmlId = typeof route.query.channel === 'string' ? route.query.channel : null;

const { data: initialExplorerData } = await useAsyncData(
  `explorer-initial-${initialSourceId ?? 'all'}-${initialSearchQuery}-${initialChannelXmlId ?? 'first'}`,
  async () => {
    const fetchedChannels = await api.getChannels(initialSourceId, initialSearchQuery.trim());
    let fetchedActive: Channel | null = null;
    let fetchedProgrammes: Programme[] = [];
    if (fetchedChannels.length > 0) {
      const matchQuery = initialChannelXmlId
        ? fetchedChannels.find((c) => c.xml_id === initialChannelXmlId)
        : undefined;
      fetchedActive = matchQuery ?? fetchedChannels[0] ?? null;
      if (fetchedActive) {
        fetchedProgrammes = await api.getProgrammes(fetchedActive.source_id, fetchedActive.xml_id, {
          onlyFuture: true,
        });
      }
    }
    return {
      channels: fetchedChannels,
      activeChannel: fetchedActive,
      programmes: fetchedProgrammes,
    };
  },
  {
    getCachedData: (key, nuxtApp) =>
      nuxtApp.isHydrating ? nuxtApp.payload.data[key] : undefined,
  },
);

const selectedSourceId = ref<string | null>(initialSourceId);
const searchQuery = ref(initialSearchQuery);
const channels = ref<Channel[]>(initialExplorerData.value?.channels ?? []);
const loadingChannels = ref(false);
const activeChannel = ref<Channel | null>(initialExplorerData.value?.activeChannel ?? null);
const programmes = ref<Programme[]>(initialExplorerData.value?.programmes ?? []);
const loadingProgrammes = ref(false);
const targetPresetId = ref<string | null>(null);
const targetPresetSlug = computed(
  () => presets.value.find((p) => p.id === targetPresetId.value)?.slug ?? targetPresetId.value,
);
const addingToPreset = ref(false);
const actionFeedback = ref<string | null>(null);

watch(
  presets,
  (list) => {
    const first = list[0];
    if (first && !targetPresetId.value) {
      targetPresetId.value = first.id;
    }
  },
  { immediate: true },
);

watch(
  () => route.query.sourceId,
  (val) => {
    const parsed = parseSourceQuery(val);
    if (parsed !== selectedSourceId.value) {
      selectedSourceId.value = parsed;
      loadChannels();
    }
  },
);

function syncQueryUrl() {
  const nextQuery: Record<string, string> = {};
  if (selectedSourceId.value) nextQuery.sourceId = selectedSourceId.value;
  if (searchQuery.value.trim()) nextQuery.q = searchQuery.value.trim();
  if (activeChannel.value) nextQuery.channel = activeChannel.value.xml_id;
  router.replace({ query: nextQuery });
}

async function selectChannel(ch: Channel, updateUrl = true) {
  activeChannel.value = ch;
  actionFeedback.value = null;
  if (updateUrl) {
    syncQueryUrl();
  }
  loadingProgrammes.value = true;
  try {
    programmes.value = await api.getProgrammes(ch.source_id, ch.xml_id, { onlyFuture: true });
  } finally {
    loadingProgrammes.value = false;
  }
}

async function loadChannels() {
  loadingChannels.value = true;
  try {
    channels.value = await api.getChannels(selectedSourceId.value, searchQuery.value.trim());
    if (channels.value.length > 0) {
      const requestedChannelXmlId =
        typeof route.query.channel === 'string' ? route.query.channel : null;
      const matchExisting = channels.value.find(
        (c) =>
          activeChannel.value &&
          c.source_id === activeChannel.value.source_id &&
          c.xml_id === activeChannel.value.xml_id,
      );
      const matchQuery = requestedChannelXmlId
        ? channels.value.find((c) => c.xml_id === requestedChannelXmlId)
        : undefined;
      const next = matchExisting ?? matchQuery ?? channels.value[0];
      if (next) {
        await selectChannel(next, false);
      }
    } else {
      activeChannel.value = null;
      programmes.value = [];
    }
  } finally {
    loadingChannels.value = false;
  }
}

function onSourceFilterChange() {
  syncQueryUrl();
  loadChannels();
}

let searchTimer: ReturnType<typeof setTimeout> | null = null;
function onSearchInput() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    syncQueryUrl();
    loadChannels();
  }, 180);
}

async function addSelectedChannelToPreset() {
  if (!activeChannel.value || !targetPresetId.value) return;
  addingToPreset.value = true;
  actionFeedback.value = null;
  try {
    await api.addPresetChannels(targetPresetId.value, [
      {
        output_channel_id: activeChannel.value.xml_id,
        output_display_name: activeChannel.value.display_name,
        output_icon_url: activeChannel.value.icon_url,
        sources: [
          {
            source_id: activeChannel.value.source_id,
            channel_xml_id: activeChannel.value.xml_id,
          },
        ],
        is_selected: true,
      },
    ]);
    actionFeedback.value = `Added "${activeChannel.value.display_name}" to preset.`;
    await refreshPresets();
  } catch (err) {
    actionFeedback.value = err instanceof Error ? err.message : 'Could not add channel.';
  } finally {
    addingToPreset.value = false;
  }
}

function formatTimeRange(p: Programme): string {
  return formatProgrammeTimeRange(
    p.start_iso,
    p.stop_iso,
    p.start_time,
    p.stop_time,
    isHydrated.value,
  );
}
</script>

<template>
  <div class="space-y-4">
    <!-- Filter Bar -->
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
      <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
        <div class="relative flex-1 max-w-sm">
          <Search class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Search channels by name or XML ID..."
            class="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
            @input="onSearchInput"
          />
        </div>

        <select
          v-model="selectedSourceId"
          class="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
          @change="onSourceFilterChange"
        >
          <option :value="null">All SQLite Sources ({{ sources.length }})</option>
          <option v-for="s in sources" :key="s.id" :value="s.id">
            {{ s.name }} ({{ s.channel_count }} channels)
          </option>
        </select>
      </div>

      <div class="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
        {{ channels.length }} channels matched
      </div>
    </div>

    <!-- Empty State -->
    <div
      v-if="sources.length === 0"
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-6 py-12 text-center"
    >
      <Tv class="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
      <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">No channels in SQLite yet</h3>
      <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
        Add an EPG XML URL in Sources first to inspect channels and programme schedules.
      </p>
      <NuxtLink
        to="/sources"
        class="mt-4 inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
      >
        Go to Sources
      </NuxtLink>
    </div>

    <!-- Split Two-Pane Explorer -->
    <div v-else class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      <!-- Left: Channels List -->
      <section class="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col max-h-[680px]">
        <div class="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 flex items-center justify-between">
          <h3 class="text-xs font-semibold text-slate-700 dark:text-slate-300">Parsed Channels</h3>
          <span class="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">Count</span>
        </div>

        <div v-if="loadingChannels" class="p-4 space-y-2">
          <div class="h-11 bg-slate-100 dark:bg-slate-800 rounded animate-pulse"></div>
          <div class="h-11 bg-slate-100 dark:bg-slate-800 rounded animate-pulse"></div>
          <div class="h-11 bg-slate-100 dark:bg-slate-800 rounded animate-pulse"></div>
        </div>

        <div v-else-if="channels.length === 0" class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          No channels match your filter.
        </div>

        <div v-else class="divide-y divide-slate-200 dark:divide-slate-800 overflow-y-auto flex-1">
          <button
            v-for="ch in channels"
            :key="`${ch.source_id}-${ch.xml_id}`"
            type="button"
            class="w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 transition-colors"
            :class="
              activeChannel &&
              activeChannel.source_id === ch.source_id &&
              activeChannel.xml_id === ch.xml_id
                ? 'bg-blue-50/80 dark:bg-blue-950/50 text-blue-950 dark:text-blue-100'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-900 dark:text-slate-100'
            "
            @click="selectChannel(ch)"
          >
            <div class="min-w-0">
              <div class="text-sm font-medium truncate">{{ ch.display_name }}</div>
              <div class="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate mt-0.5">
                <span class="font-mono text-slate-600 dark:text-slate-300">{{ ch.xml_id }}</span>
                <span aria-hidden="true">·</span>
                <span class="truncate">{{ ch.source_name }}</span>
              </div>
            </div>
            <div class="text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
              {{ ch.programme_count }}
            </div>
          </button>
        </div>
      </section>

      <!-- Right: Programmes List -->
      <section class="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col max-h-[680px]">
        <div v-if="activeChannel" class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="min-w-0">
            <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {{ activeChannel.display_name }}
            </h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
              <span class="font-mono">{{ activeChannel.xml_id }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ activeChannel.source_name }}</span>
              <span aria-hidden="true">·</span>
              <span class="tabular-nums">
                <template v-if="!loadingProgrammes">{{ programmes.length }} upcoming</template>
                <template v-else>{{ activeChannel.programme_count }} programmes</template>
              </span>
            </p>
          </div>

          <div v-if="presets.length > 0" class="flex items-center gap-2 shrink-0">
            <select
              v-model="targetPresetId"
              class="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 max-w-[160px]"
            >
              <option v-for="p in presets" :key="p.id" :value="p.id">
                {{ p.name }}
              </option>
            </select>
            <button
              type="button"
              :disabled="addingToPreset"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              @click="addSelectedChannelToPreset"
            >
              <Plus class="w-3.5 h-3.5" />
              <span>Add to Preset</span>
            </button>
          </div>
        </div>

        <div
          v-if="actionFeedback"
          class="px-5 py-2 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-3"
        >
          <span>{{ actionFeedback }}</span>
          <NuxtLink
            v-if="targetPresetSlug"
            :to="`/presets/${targetPresetSlug}`"
            class="font-medium underline whitespace-nowrap shrink-0"
          >
            Open Preset
          </NuxtLink>
        </div>

        <div v-if="!activeChannel" class="p-12 text-center text-sm text-slate-500 dark:text-slate-400 my-auto">
          <CalendarClock class="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          Select a channel on the left to inspect its parsed programmes.
        </div>

        <div v-else-if="loadingProgrammes" class="p-5 space-y-3">
          <div class="h-16 bg-slate-100 dark:bg-slate-800 rounded animate-pulse"></div>
          <div class="h-16 bg-slate-100 dark:bg-slate-800 rounded animate-pulse"></div>
          <div class="h-16 bg-slate-100 dark:bg-slate-800 rounded animate-pulse"></div>
        </div>

        <div v-else-if="programmes.length === 0" class="p-10 text-center text-sm text-slate-500 dark:text-slate-400 my-auto">
          <template v-if="activeChannel.programme_count > 0">
            No upcoming programmes with a future end time for this channel.
          </template>
          <template v-else>
            This channel has channel metadata defined in the XML, but 0 programme entries in this source.
          </template>
        </div>

        <div v-else class="divide-y divide-slate-200 dark:divide-slate-800 overflow-y-auto flex-1">
          <article
            v-for="prog in programmes"
            :key="prog.id"
            class="px-5 py-3.5 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              <h4 class="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {{ prog.title }}
                <span v-if="prog.sub_title" class="font-normal text-slate-600 dark:text-slate-400">
                  — {{ prog.sub_title }}
                </span>
              </h4>
              <span class="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {{ formatTimeRange(prog) }}
              </span>
            </div>

            <p v-if="prog.description" class="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              {{ prog.description }}
            </p>

            <div
              v-if="prog.category || prog.episode_num || prog.rating"
              class="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1.5"
            >
              <span v-if="prog.category">{{ prog.category }}</span>
              <span v-if="prog.category && prog.episode_num" aria-hidden="true">·</span>
              <span v-if="prog.episode_num" class="font-mono">{{ prog.episode_num }}</span>
              <span v-if="(prog.category || prog.episode_num) && prog.rating" aria-hidden="true">·</span>
              <span v-if="prog.rating" class="font-mono">Rated {{ prog.rating }}</span>
            </div>
          </article>
        </div>
      </section>
    </div>
  </div>
</template>
