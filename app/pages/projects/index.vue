<script setup lang="ts">
import { ArrowRight, Copy, Download, FolderKanban, Plus, Radio, Trash2 } from 'lucide-vue-next';
import type { CreateProjectSubmitPayload } from '~/components/CreateProjectModal.vue';
import type { Project } from '~/types/epg';
import { formatTimestamp as formatUtcOrLocalTimestamp, useHydrated } from '~/utils/format';

definePageMeta({ auth: true });
useHead({ title: 'Projects — EPG Studio' });

const api = useApi();
const { presets, projects, refreshProjects, refreshAll } = useWorkspaceData();
const isHydrated = useHydrated();

const showCreateModal = ref(false);
const creatingProject = ref(false);
const createModalError = ref<string | null>(null);
const duplicatingId = ref<string | null>(null);
const deletingId = ref<string | null>(null);
const nowPlayingProject = ref<Project | null>(null);
const errorMsg = ref<string | null>(null);

function formatTimestamp(iso: string): string {
  return formatUtcOrLocalTimestamp(iso, isHydrated.value);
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

async function handleDuplicateProject(project: Project) {
  if (duplicatingId.value) return;
  duplicatingId.value = project.id;
  errorMsg.value = null;
  try {
    const duplicated = await api.duplicateProject(project.id);
    await refreshProjects();
    await navigateTo(`/projects/${duplicated.slug}`);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Failed to duplicate project.';
  } finally {
    duplicatingId.value = null;
  }
}

async function handleDeleteProject(project: Project) {
  if (deletingId.value) return;
  deletingId.value = project.id;
  errorMsg.value = null;
  const previousProjects = projects.value;
  projects.value = projects.value.filter((p) => p.id !== project.id);
  try {
    await api.deleteProject(project.id);
    void refreshProjects().catch(() => {});
  } catch (err) {
    projects.value = previousProjects;
    errorMsg.value = err instanceof Error ? err.message : 'Failed to delete project.';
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
        <h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">Projects</h2>
        <p class="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          Combine reusable Channel Presets into final lineups and remap them to custom output
          Channel IDs for each player or playlist.
        </p>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
        @click="openCreateModal"
      >
        <Plus class="w-4 h-4" />
        <span>New Project</span>
      </button>
    </section>

    <div
      v-if="errorMsg"
      class="p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 text-sm text-red-800 dark:text-red-200"
    >
      {{ errorMsg }}
    </div>

    <!-- Empty State -->
    <div
      v-if="projects.length === 0"
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-6 py-12 text-center"
    >
      <FolderKanban class="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
      <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Create a lineup project</h3>
      <p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
        Projects use your Channel Presets as ordered fallbacks instead of raw sources, letting you
        reuse preset groups across multiple outputs with different channel IDs.
      </p>
      <div class="mt-4 flex items-center justify-center gap-3">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
          @click="openCreateModal"
        >
          <Plus class="w-4 h-4" />
          <span>Create First Project</span>
        </button>
        <NuxtLink
          v-if="presets.length === 0"
          to="/presets"
          class="inline-flex items-center px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
        >
          Create Presets First
        </NuxtLink>
      </div>
    </div>

    <!-- Projects Table -->
    <section
      v-else
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-400">
              <th class="py-2.5 px-5">Project Name</th>
              <th class="py-2.5 px-4 text-right">Selected</th>
              <th class="py-2.5 px-4 text-right">Total Channels</th>
              <th class="py-2.5 px-4">Updated</th>
              <th class="py-2.5 px-5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            <tr
              v-for="project in projects"
              :key="project.id"
              class="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
            >
              <td class="py-3.5 px-5">
                <NuxtLink
                  :to="`/projects/${project.slug}`"
                  class="font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  {{ project.name }}
                </NuxtLink>
                <p
                  v-if="project.description"
                  class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1"
                >
                  {{ project.description }}
                </p>
              </td>
              <td class="py-3.5 px-4 text-right font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums">
                {{ project.selected_channels }}
              </td>
              <td class="py-3.5 px-4 text-right font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums">
                {{ project.total_channels }}
              </td>
              <td class="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                {{ formatTimestamp(project.updated_at) }}
              </td>
              <td class="py-3.5 px-5 text-right whitespace-nowrap">
                <div class="inline-flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
                    title="Preview what is currently playing"
                    @click="nowPlayingProject = project"
                  >
                    <Radio class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Now Playing</span>
                  </button>
                  <NuxtLink
                    :to="`/projects/${project.slug}`"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors"
                  >
                    <span>Configure</span>
                    <ArrowRight class="w-3.5 h-3.5" />
                  </NuxtLink>
                  <NuxtLink
                    :to="`/export/${project.slug}`"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
                  >
                    <Download class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>Export</span>
                  </NuxtLink>
                  <button
                    type="button"
                    :disabled="duplicatingId === project.id"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors disabled:opacity-50"
                    title="Duplicate project"
                    @click="handleDuplicateProject(project)"
                  >
                    <Copy class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>{{ duplicatingId === project.id ? 'Copying...' : 'Duplicate' }}</span>
                  </button>
                  <button
                    type="button"
                    :disabled="deletingId === project.id"
                    class="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-red-50 dark:hover:bg-red-950/50 hover:border-red-200 dark:hover:border-red-800/70 transition-colors disabled:opacity-50"
                    title="Delete project"
                    @click="handleDeleteProject(project)"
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

    <CreateProjectModal
      :open="showCreateModal"
      :creating="creatingProject"
      :error="createModalError"
      @close="showCreateModal = false"
      @submit="handleCreateProject"
    />

    <ProjectNowPlayingModal
      :open="nowPlayingProject !== null"
      :project="nowPlayingProject"
      @close="nowPlayingProject = null"
    />
  </div>
</template>
