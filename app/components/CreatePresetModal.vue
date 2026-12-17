<script setup lang="ts">
import { AlertCircle, FileCode2, Link2, Upload, X } from 'lucide-vue-next';
import { formatNumber } from '~/utils/format';

export interface CreatePresetSubmitPayload {
  name: string;
  description?: string;
  sourceId?: string | null;
  xmlUrl?: string;
  xmlContent?: string;
  xmlFileName?: string;
}

const props = defineProps<{
  open: boolean;
  creating: boolean;
  error?: string | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'submit', payload: CreatePresetSubmitPayload): void;
}>();

const { sources } = useWorkspaceData();

const mode = ref<'empty' | 'xml'>('empty');
const xmlMethod = ref<'source' | 'url' | 'file'>('source');
const selectedSourceId = ref<string | null>(null);
const xmlUrl = ref('');
const uploadedFileName = ref('');
const uploadedFileSize = ref(0);
const uploadedXmlContent = ref('');
const localError = ref<string | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);

const name = ref('');
const description = ref('');
const nameTouched = ref(false);

const selectedSource = computed(
  () => sources.value.find((s) => s.id === selectedSourceId.value) ?? null,
);

const displayError = computed(() => localError.value || props.error || null);

function deriveNameFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const tail = parsed.pathname.split('/').filter(Boolean).pop();
    return tail ? `${parsed.hostname} (${tail})` : parsed.hostname;
  } catch {
    return '';
  }
}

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
  if (xmlMethod.value === 'source') {
    name.value = selectedSource.value?.name ?? '';
  } else if (xmlMethod.value === 'url') {
    name.value = deriveNameFromUrl(xmlUrl.value);
  } else if (xmlMethod.value === 'file') {
    name.value = uploadedFileName.value.replace(/\.xml$/i, '');
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      mode.value = 'empty';
      xmlMethod.value = sources.value.length > 0 ? 'source' : 'url';
      selectedSourceId.value = sources.value[0]?.id ?? null;
      xmlUrl.value = '';
      uploadedFileName.value = '';
      uploadedFileSize.value = 0;
      uploadedXmlContent.value = '';
      localError.value = null;
      name.value = '';
      description.value = '';
      nameTouched.value = false;
    }
  },
);

watch(mode, () => {
  localError.value = null;
  if (mode.value === 'xml' && xmlMethod.value === 'source' && sources.value.length === 0) {
    xmlMethod.value = 'url';
  }
  if (mode.value === 'xml' && xmlMethod.value === 'source' && !selectedSourceId.value && sources.value[0]) {
    selectedSourceId.value = sources.value[0].id;
  }
  syncAutoName();
});

watch(xmlMethod, () => {
  localError.value = null;
  if (xmlMethod.value === 'source' && !selectedSourceId.value && sources.value[0]) {
    selectedSourceId.value = sources.value[0].id;
  }
  syncAutoName();
});

watch([selectedSource, xmlUrl, uploadedFileName], () => {
  syncAutoName();
});

function onNameInput() {
  nameTouched.value = name.value.trim().length > 0;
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
  if (xmlMethod.value === 'source') return Boolean(selectedSourceId.value);
  if (xmlMethod.value === 'url') return xmlUrl.value.trim().length > 0;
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

  if (xmlMethod.value === 'source') {
    if (!selectedSourceId.value) return;
    emit('submit', {
      name: trimmedName,
      description: description.value.trim() || undefined,
      sourceId: selectedSourceId.value,
    });
    return;
  }

  if (xmlMethod.value === 'url') {
    const trimmedUrl = xmlUrl.value.trim();
    if (!trimmedUrl) return;
    emit('submit', {
      name: trimmedName,
      description: description.value.trim() || undefined,
      xmlUrl: trimmedUrl,
    });
    return;
  }

  if (!uploadedXmlContent.value.trim()) return;
  emit('submit', {
    name: trimmedName,
    description: description.value.trim() || undefined,
    xmlContent: uploadedXmlContent.value,
    xmlFileName: uploadedFileName.value || undefined,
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
        <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100">Create Channel Preset</h3>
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
            Preset Setup
          </span>
          <div
            class="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            role="group"
            aria-label="Preset creation mode"
          >
            <button
              type="button"
              class="px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap"
              :class="
                mode === 'empty'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              "
              @click="mode = 'empty'"
            >
              Empty Preset
            </button>
            <button
              type="button"
              class="px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap"
              :class="
                mode === 'xml'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              "
              @click="mode = 'xml'"
            >
              From XML
            </button>
          </div>
        </div>

        <div v-if="mode === 'xml'" class="space-y-3">
          <div>
            <span class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              XML Input
            </span>
            <div
              class="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              role="group"
              aria-label="XML input method"
            >
              <button
                type="button"
                :disabled="sources.length === 0"
                class="px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                :class="
                  xmlMethod === 'source'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                "
                @click="xmlMethod = 'source'"
              >
                Saved Source
              </button>
              <button
                type="button"
                class="px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap"
                :class="
                  xmlMethod === 'url'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                "
                @click="xmlMethod = 'url'"
              >
                XML URL
              </button>
              <button
                type="button"
                class="px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap"
                :class="
                  xmlMethod === 'file'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                "
                @click="xmlMethod = 'file'"
              >
                Upload .xml
              </button>
            </div>
          </div>

          <div v-if="xmlMethod === 'source'">
            <label for="new-preset-source" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Saved XML Feed
            </label>
            <select
              id="new-preset-source"
              v-model="selectedSourceId"
              required
              class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
            >
              <option v-for="s in sources" :key="s.id" :value="s.id">
                {{ s.name }} ({{ formatNumber(s.channel_count) }} channels)
              </option>
            </select>
            <p v-if="selectedSource" class="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              Populates all {{ formatNumber(selectedSource.channel_count) }} channels using their
              source names and XML IDs, mapped to <span class="font-medium text-slate-700 dark:text-slate-300">{{ selectedSource.name }}</span>.
            </p>
          </div>

          <div v-else-if="xmlMethod === 'url'">
            <label for="new-preset-xml-url" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              XMLTV Feed URL
            </label>
            <div class="relative">
              <Link2 class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="new-preset-xml-url"
                v-model="xmlUrl"
                type="url"
                required
                placeholder="https://example.org/epg/guide.xml.gz"
                class="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
              />
            </div>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              Fetches the remote <span class="font-mono">.xml</span> or <span class="font-mono">.xml.gz</span> file, saves it as a source, and populates all channel names and IDs.
            </p>
          </div>

          <div v-else>
            <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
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
                Picks up channel names and XML IDs from your local <span class="font-mono">.xml</span> file without creating a new source.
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
        </div>

        <div>
          <label for="new-preset-name" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Preset Name
          </label>
          <input
            id="new-preset-name"
            v-model="name"
            type="text"
            required
            placeholder="e.g. Living Room TV Lineup"
            class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
            @input="onNameInput"
          />
        </div>

        <div>
          <label for="new-preset-desc" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Description (Optional)
          </label>
          <textarea
            id="new-preset-desc"
            v-model="description"
            rows="2"
            placeholder="Notes on source priority or regional channels..."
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
            {{
              creating
                ? mode === 'xml' && xmlMethod === 'url'
                  ? 'Fetching & Creating...'
                  : 'Creating...'
                : mode === 'xml'
                  ? 'Create from XML'
                  : 'Create Preset'
            }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
