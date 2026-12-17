<script setup lang="ts">
import { AlertCircle, CheckCircle2, FileCode2, Loader2, Upload, X } from 'lucide-vue-next';
import type { UpdatePresetXmlResult } from '~/types/epg';

const props = defineProps<{
  open: boolean;
  presetId: string;
  presetName: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'updated', result: UpdatePresetXmlResult): void;
}>();

const api = useApi();

const fileInputRef = ref<HTMLInputElement | null>(null);
const uploadedFileName = ref('');
const uploadedFileSize = ref(0);
const uploadedXmlContent = ref('');
const removeMissing = ref(false);
const analyzing = ref(false);
const applying = ref(false);
const preview = ref<UpdatePresetXmlResult | null>(null);
const errorMsg = ref<string | null>(null);

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      resetState();
    }
  },
);

function resetState() {
  uploadedFileName.value = '';
  uploadedFileSize.value = 0;
  uploadedXmlContent.value = '';
  removeMissing.value = false;
  analyzing.value = false;
  applying.value = false;
  preview.value = null;
  errorMsg.value = null;
  if (fileInputRef.value) {
    fileInputRef.value.value = '';
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function triggerFilePick() {
  fileInputRef.value?.click();
}

async function handleFileSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  errorMsg.value = null;
  preview.value = null;

  if (file.size > 50 * 1024 * 1024) {
    errorMsg.value = 'XML file exceeds the 50 MB limit.';
    input.value = '';
    return;
  }

  let content = '';
  try {
    content = await file.text();
  } catch {
    errorMsg.value = 'Unable to read the selected .xml file.';
    input.value = '';
    return;
  }

  if (!content.trim()) {
    errorMsg.value = 'Selected XML file is empty.';
    input.value = '';
    return;
  }

  uploadedFileName.value = file.name;
  uploadedFileSize.value = file.size;
  uploadedXmlContent.value = content;
  analyzing.value = true;

  try {
    preview.value = await api.updatePresetFromXml(props.presetId, content, { dryRun: true });
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to inspect XML channels.';
  } finally {
    analyzing.value = false;
  }
}

const hasApplicableChanges = computed(() => {
  if (!preview.value) return false;
  if (preview.value.addedCount > 0) return true;
  return removeMissing.value && preview.value.missing.length > 0;
});

async function handleApplyUpdate() {
  if (!uploadedXmlContent.value || !preview.value || !hasApplicableChanges.value || applying.value) {
    return;
  }
  errorMsg.value = null;
  applying.value = true;
  try {
    const result = await api.updatePresetFromXml(props.presetId, uploadedXmlContent.value, {
      dryRun: false,
      removeMissing: removeMissing.value,
    });
    emit('updated', result);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to update preset from XML.';
  } finally {
    applying.value = false;
  }
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 bg-slate-900/40 dark:bg-black/65 flex items-center justify-center p-4"
    @click.self="emit('close')"
  >
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-xl p-5 shadow-lg max-h-[88vh] flex flex-col">
      <div class="flex items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div class="min-w-0">
          <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
            Update Preset from XML
          </h3>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            Compare <span class="font-medium text-slate-700 dark:text-slate-300">{{ presetName }}</span> against an uploaded <span class="font-mono">.xml</span> file without creating a source.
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

      <div class="py-4 space-y-4 overflow-y-auto flex-1">
        <input
          ref="fileInputRef"
          type="file"
          accept=".xml,text/xml,application/xml"
          class="hidden"
          @change="handleFileSelected"
        />

        <div
          v-if="!uploadedFileName"
          class="border border-dashed border-slate-300 dark:border-slate-700 rounded-md bg-slate-50/70 dark:bg-slate-950/60 p-5 text-center"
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
            Checks for channel IDs missing from the XML and appends new channel IDs to the end of the preset list.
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
              :disabled="analyzing || applying"
              class="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 whitespace-nowrap disabled:opacity-50"
              @click="triggerFilePick"
            >
              Replace
            </button>
            <button
              type="button"
              :disabled="analyzing || applying"
              class="p-1 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded disabled:opacity-50"
              title="Clear selected file"
              @click="resetState"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div v-if="analyzing" class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <Loader2 class="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
          <span>Checking channel IDs against preset...</span>
        </div>

        <div
          v-if="errorMsg"
          class="flex items-start gap-2 p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 text-xs text-red-800 dark:text-red-200"
        >
          <AlertCircle class="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <span>{{ errorMsg }}</span>
        </div>

        <div v-if="preview" class="space-y-4">
          <div class="grid grid-cols-3 gap-3 text-xs border-y border-slate-200 dark:border-slate-800 py-3">
            <div>
              <div class="text-slate-500 dark:text-slate-400">Already in Preset</div>
              <div class="text-base font-semibold font-mono text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                {{ preview.matchedCount }}
              </div>
            </div>
            <div>
              <div class="text-slate-500 dark:text-slate-400">New IDs to Append</div>
              <div class="text-base font-semibold font-mono text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                +{{ preview.addedCount }}
              </div>
            </div>
            <div>
              <div class="text-slate-500 dark:text-slate-400">Missing in XML</div>
              <div class="text-base font-semibold font-mono text-amber-700 dark:text-amber-400 tabular-nums mt-0.5">
                {{ preview.missing.length }}
              </div>
            </div>
          </div>

          <div v-if="preview.addedCount > 0" class="space-y-1.5">
            <div class="text-xs font-semibold text-slate-700 dark:text-slate-300">
              New Channels (will be added to the end of the list)
            </div>
            <div class="max-h-36 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
              <div
                v-for="ch in preview.added"
                :key="ch.output_channel_id"
                class="px-3 py-1.5 flex items-center justify-between gap-3 text-xs"
              >
                <span class="font-medium text-slate-900 dark:text-slate-100 truncate">{{ ch.output_display_name }}</span>
                <span class="font-mono text-slate-500 dark:text-slate-400 shrink-0">{{ ch.output_channel_id }}</span>
              </div>
            </div>
          </div>

          <div v-if="preview.missing.length > 0" class="space-y-2">
            <div class="text-xs font-semibold text-amber-800 dark:text-amber-300">
              Preset Channels Missing from Uploaded XML ({{ preview.missing.length }})
            </div>
            <div class="max-h-36 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20 rounded-md">
              <div
                v-for="ch in preview.missing"
                :key="ch.id"
                class="px-3 py-1.5 flex items-center justify-between gap-3 text-xs"
              >
                <span class="font-medium text-slate-900 dark:text-slate-100 truncate">{{ ch.output_display_name }}</span>
                <span class="font-mono text-slate-600 dark:text-slate-400 shrink-0">{{ ch.output_channel_id }}</span>
              </div>
            </div>
            <label class="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                v-model="removeMissing"
                type="checkbox"
                class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-blue-600 focus:ring-blue-600"
              />
              <span>Also remove these {{ preview.missing.length }} missing {{ preview.missing.length === 1 ? 'channel' : 'channels' }} from the preset</span>
            </label>
          </div>

          <div
            v-if="preview.addedCount === 0 && preview.missing.length === 0"
            class="flex items-center gap-2 p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-900 dark:text-emerald-200"
          >
            <CheckCircle2 class="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>All channel IDs in this XML already match your preset.</span>
          </div>
        </div>
      </div>

      <div class="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
        <button
          type="button"
          class="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70"
          @click="emit('close')"
        >
          Cancel
        </button>
        <button
          type="button"
          :disabled="!hasApplicableChanges || analyzing || applying"
          class="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          @click="handleApplyUpdate"
        >
          {{ applying ? 'Updating...' : 'Update Preset' }}
        </button>
      </div>
    </div>
  </div>
</template>
