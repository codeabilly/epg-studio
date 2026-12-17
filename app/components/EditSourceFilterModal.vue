<script setup lang="ts">
import { AlertCircle, ListFilter, Loader2, X } from 'lucide-vue-next';
import type { ProgrammeFilterMatchMode, Source } from '~/types/epg';

const props = defineProps<{
  open: boolean;
  source: Source | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'saved', updated: Source & { excludedProgrammesCount?: number }): void;
}>();

const api = useApi();

const filterInput = ref('');
const matchMode = ref<ProgrammeFilterMatchMode>('contains');
const caseSensitive = ref(false);
const applyToExisting = ref(true);
const saving = ref(false);
const errorMsg = ref<string | null>(null);

watch(
  () => [props.open, props.source] as const,
  ([isOpen, src]) => {
    if (isOpen && src) {
      filterInput.value = src.programme_filter ?? '';
      matchMode.value = src.programme_filter_match_mode ?? 'contains';
      caseSensitive.value = Boolean(src.programme_filter_case_sensitive);
      applyToExisting.value = true;
      saving.value = false;
      errorMsg.value = null;
    }
  },
);

const trimmedFilter = computed(() => filterInput.value.trim());

async function handleSave() {
  if (!props.source || saving.value) return;
  errorMsg.value = null;
  saving.value = true;

  try {
    const nextFilter = trimmedFilter.value || null;
    const updated = await api.updateSourceFilter(props.source.id, nextFilter, {
      matchMode: matchMode.value,
      caseSensitive: caseSensitive.value,
      applyToExisting: Boolean(nextFilter) && applyToExisting.value,
    });
    emit('saved', updated);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to update programme filter.';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div
    v-if="open && source"
    class="fixed inset-0 z-50 bg-slate-900/40 dark:bg-black/65 flex items-center justify-center p-4"
    @click.self="emit('close')"
  >
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-md p-5 shadow-lg">
      <div class="flex items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div class="min-w-0">
          <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
            Edit Programme Filter
          </h3>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            Source: <span class="font-medium text-slate-700 dark:text-slate-300">{{ source.name }}</span>
          </p>
        </div>
        <button
          type="button"
          class="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
          @click="emit('close')"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <form class="pt-4 space-y-4" @submit.prevent="handleSave">
        <div>
          <div class="flex items-center justify-between gap-2 mb-1">
            <label for="edit-source-programme-filter" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Filter Out Programmes Text
            </label>
            <button
              v-if="filterInput"
              type="button"
              class="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              @click="filterInput = ''"
            >
              Clear
            </button>
          </div>
          <div class="relative">
            <ListFilter class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="edit-source-programme-filter"
              v-model="filterInput"
              type="text"
              maxlength="200"
              placeholder="e.g. Placeholder, Teleshopping, No EPG Information"
              class="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="edit-source-match-mode" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Match Type
            </label>
            <select
              id="edit-source-match-mode"
              v-model="matchMode"
              class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
            >
              <option value="contains">Contains</option>
              <option value="starts_with">Starts with</option>
              <option value="ends_with">Ends with</option>
              <option value="exact">Exact match</option>
            </select>
          </div>

          <div>
            <label for="edit-source-case-sensitive" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Casing
            </label>
            <select
              id="edit-source-case-sensitive"
              v-model="caseSensitive"
              class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
            >
              <option :value="false">Case insensitive</option>
              <option :value="true">Case sensitive</option>
            </select>
          </div>
        </div>

        <p class="text-[11px] text-slate-500 dark:text-slate-400">
          Matches against each programme's title or description. Leave text blank to disable filtering.
        </p>

        <label
          v-if="trimmedFilter"
          class="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none"
        >
          <input
            v-model="applyToExisting"
            type="checkbox"
            class="mt-0.5 w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-blue-600 focus:ring-blue-600"
          />
          <span>Immediately remove matching programmes currently stored in SQLite</span>
        </label>

        <p
          v-else-if="source.programme_filter"
          class="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-md p-2.5"
        >
          Clearing the filter takes effect on future refreshes. Previously excluded programmes can be restored by refreshing this source.
        </p>

        <div
          v-if="errorMsg"
          class="flex items-start gap-2 p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 text-xs text-red-800 dark:text-red-200"
        >
          <AlertCircle class="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <span>{{ errorMsg }}</span>
        </div>

        <div class="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            class="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70"
            @click="emit('close')"
          >
            Cancel
          </button>
          <button
            type="submit"
            :disabled="saving"
            class="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Loader2 v-if="saving" class="w-3.5 h-3.5 animate-spin" />
            <span>{{ saving ? 'Saving...' : 'Save Filter' }}</span>
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
