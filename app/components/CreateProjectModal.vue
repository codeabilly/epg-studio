<script setup lang="ts">
import { AlertCircle, CheckSquare, FileCode2, Square, Upload, X } from 'lucide-vue-next';
import { formatNumber } from '~/utils/format';

export interface CreateProjectSubmitPayload {
  name: string;
  description?: string;
  presetIds?: string[];
  xmlContent?: string;
}

const props = defineProps<{
  open: boolean;
  creating: boolean;
  error?: string | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'submit', payload: CreateProjectSubmitPayload): void;
}>();

const { presets, refreshPresets } = useWorkspaceData();

const mode = ref<'empty' | 'presets' | 'xml'>('empty');
const selectedPresetIds = ref<string[]>([]);
const uploadedFileName = ref('');
const uploadedFileSize = ref(0);
const uploadedXmlContent = ref('');
const localError = ref<string | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);

const name = ref('');
const description = ref('');
const nameTouched = ref(false);

const displayError = computed(() => localError.value || props.error || null);

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function syncAutoName() {
  if (nameTouched.value) return;
  if (mode.value === 'empty') {
    name.value = '';
    return;
  }
  if (mode.value === 'presets') {
    if (selectedPresetIds.value.length === 1) {
      const p = presets.value.find((item) => item.id === selectedPresetIds.value[0]);
      name.value = p?.name ?? '';
    } else if (selectedPresetIds.value.length > 1) {
      name.value = '';
    }
    return;
  }
  name.value = uploadedFileName.value.replace(/\.xml$/i, '');
}

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      mode.value = presets.value.length > 0 ? 'presets' : 'empty';
      selectedPresetIds.value = presets.value[0] ? [presets.value[0].id] : [];
      uploadedFileName.value = '';
      uploadedFileSize.value = 0;
      uploadedXmlContent.value = '';
      localError.value = null;
      name.value = '';
      description.value = '';
      nameTouched.value = false;
      syncAutoName();

      if (presets.value.length === 0) {
        await refreshPresets().catch(() => {});
        if (props.open && presets.value.length > 0 && !nameTouched.value && mode.value === 'empty') {
          mode.value = 'presets';
          selectedPresetIds.value = presets.value[0] ? [presets.value[0].id] : [];
          syncAutoName();
        }
      }
    }
  },
);

watch(mode, () => {
  localError.value = null;
  if (mode.value === 'presets' && selectedPresetIds.value.length === 0 && presets.value[0]) {
    selectedPresetIds.value = [presets.value[0].id];
  }
  syncAutoName();
});

watch(selectedPresetIds, () => {
  syncAutoName();
});

function onNameInput() {
  nameTouched.value = name.value.trim().length > 0;
}

function togglePresetSelection(presetId: string) {
  if (selectedPresetIds.value.includes(presetId)) {
    selectedPresetIds.value = selectedPresetIds.value.filter((id) => id !== presetId);
  } else {
    selectedPresetIds.value = [...selectedPresetIds.value, presetId];
  }
}

function triggerFilePick() {
  fileInputRef.value?.click();
}

function clearUploadedFile() {
  uploadedFileName.value = '';
  uploadedFileSize.value = 0;
  uploadedXmlContent.value = '';
  localError.value = null;
  if (fileInputRef.value) {
    fileInputRef.value.value = '';
  }
  syncAutoName();
}

async function handleFileSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  localError.value = null;
  if (file.size > 50 * 1024 * 1024) {
    localError.value = 'XML file exceeds the 50 MB limit.';
    input.value = '';
    return;
  }

  try {
    const content = await file.text();
    if (!content.trim()) {
      localError.value = 'Selected XML file is empty.';
      input.value = '';
      return;
    }
    uploadedFileName.value = file.name;
    uploadedFileSize.value = file.size;
    uploadedXmlContent.value = content;
    syncAutoName();
  } catch {
    localError.value = 'Unable to read the selected .xml file.';
  }
}

const canSubmit = computed(() => {
  if (props.creating) return false;
  if (!name.value.trim()) return false;
  if (mode.value === 'empty') return true;
  if (mode.value === 'presets') return selectedPresetIds.value.length > 0;
  return uploadedXmlContent.value.trim().length > 0;
});

function handleSubmit() {
  const trimmedName = name.value.trim();
  if (!trimmedName) return;
  localError.value = null;

  if (mode.value === 'empty') {
    emit('submit', {
      name: trimmedName,
      description: description.value.trim() || undefined,
    });
    return;
  }

  if (mode.value === 'presets') {
    if (selectedPresetIds.value.length === 0) return;
    emit('submit', {
      name: trimmedName,
      description: description.value.trim() || undefined,
      presetIds: selectedPresetIds.value,
    });
    return;
  }

  if (!uploadedXmlContent.value.trim()) return;
  emit('submit', {
    name: trimmedName,
    description: description.value.trim() || undefined,
    xmlContent: uploadedXmlContent.value,
  });
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 bg-slate-900/40 dark:bg-black/65 flex items-center justify-center p-4"
    @click.self="emit('close')"
  >
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-lg p-5 shadow-lg max-h-[90vh] overflow-y-auto">
      <div class="flex items-center justify-between mb-4">
        <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100">Create Project</h3>
        <button
          type="button"
          class="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
          @click="emit('close')"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <form class="space-y-4" @submit.prevent="handleSubmit">
        <div>
          <span class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Project Setup
          </span>
          <div
            class="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            role="group"
            aria-label="Project creation mode"
          >
            <button
              type="button"
              :disabled="presets.length === 0"
              class="px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
              :class="
                mode === 'presets'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              "
              @click="mode = 'presets'"
            >
              From Presets
            </button>
            <button
              type="button"
              class="px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap"
              :class="
                mode === 'empty'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              "
              @click="mode = 'empty'"
            >
              Empty Project
            </button>
            <button
              type="button"
              class="px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap"
              :class="
                mode === 'xml'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              "
              @click="mode = 'xml'"
            >
              From .xml File
            </button>
          </div>
        </div>

        <div v-if="mode === 'presets'" class="space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-slate-700 dark:text-slate-300">
              Select Presets to Include
            </span>
            <span class="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {{ selectedPresetIds.length }} selected
            </span>
          </div>
          <div class="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-200 dark:divide-slate-800">
            <button
              v-for="p in presets"
              :key="p.id"
              type="button"
              class="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
              @click="togglePresetSelection(p.id)"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <CheckSquare
                  v-if="selectedPresetIds.includes(p.id)"
                  class="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0"
                />
                <Square
                  v-else
                  class="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0"
                />
                <div class="min-w-0">
                  <div class="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {{ p.name }}
                  </div>
                  <div v-if="p.description" class="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {{ p.description }}
                  </div>
                </div>
              </div>
              <span class="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {{ formatNumber(p.total_channels) }} ch
              </span>
            </button>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            Imports each selected preset's channels and links them to their preset definitions. You
            can customize output Channel IDs and add fallback presets afterward.
          </p>
        </div>

        <div v-else-if="mode === 'xml'" class="space-y-2">
          <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Local .xml File
          </label>
          <input
            ref="fileInputRef"
            type="file"
            accept=".xml,text/xml,application/xml"
            class="hidden"
            @change="handleFileSelected"
          />
          <div
            v-if="!uploadedFileName"
            class="border border-dashed border-slate-300 dark:border-slate-700 rounded-md bg-slate-50/70 dark:bg-slate-950/60 p-4 text-center"
          >
            <button
              type="button"
              class="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
              @click="triggerFilePick"
            >
              <Upload class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Choose .xml File</span>
            </button>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
              Creates output channel rows from your target <span class="font-mono">.xml</span> lineup so you can assign preset fallbacks to each one.
            </p>
          </div>
          <div
            v-else
            class="flex items-center justify-between gap-3 px-3 py-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <FileCode2 class="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <div class="min-w-0">
                <div class="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                  {{ uploadedFileName }}
                </div>
                <div class="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {{ formatFileSize(uploadedFileSize) }}
                </div>
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                class="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 whitespace-nowrap"
                @click="triggerFilePick"
              >
                Replace
              </button>
              <button
                type="button"
                class="p-1 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded"
                title="Remove selected file"
                @click="clearUploadedFile"
              >
                <X class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div>
          <label for="new-project-name" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Project Name
          </label>
          <input
            id="new-project-name"
            v-model="name"
            type="text"
            required
            placeholder="e.g. Living Room IPTV Lineup"
            class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
            @input="onNameInput"
          />
        </div>

        <div>
          <label for="new-project-desc" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Description (Optional)
          </label>
          <textarea
            id="new-project-desc"
            v-model="description"
            rows="2"
            placeholder="Target player, custom channel IDs, or combined preset packs..."
            class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
          ></textarea>
        </div>

        <div
          v-if="displayError"
          class="flex items-start gap-2 p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 text-xs text-red-800 dark:text-red-200"
        >
          <AlertCircle class="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <span>{{ displayError }}</span>
        </div>

        <div class="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            class="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70"
            @click="emit('close')"
          >
            Cancel
          </button>
          <button
            type="submit"
            :disabled="!canSubmit"
            class="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            {{ creating ? 'Creating...' : 'Create Project' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
