<script setup lang="ts">
import { ArrowRight, Download, ExternalLink, FileArchive, FileCode2 } from 'lucide-vue-next';

definePageMeta({ auth: true });
useHead({ title: 'Export XML & GZ — EPG Studio' });

const { projects } = useWorkspaceData();
const { user } = useUserSession();

function getPublicXmlUrl(slug: string): string {
  const uname = user.value?.username?.trim().toLowerCase();
  return uname ? `/epg/${uname}/${slug}.xml` : `/epg/${slug}.xml`;
}

function getPublicXmlGzUrl(slug: string): string {
  const uname = user.value?.username?.trim().toLowerCase();
  return uname ? `/epg/${uname}/${slug}.xml.gz` : `/epg/${slug}.xml.gz`;
}
</script>

<template>
  <div class="space-y-5">
    <section class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
      <h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">Export XMLTV &amp; Gzip Feeds</h2>
      <p class="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
        Choose a project below to inspect the live XMLTV output or share public
        <span class="font-mono text-xs">.xml</span> and
        <span class="font-mono text-xs">.xml.gz</span> feed URLs for all channels marked for export.
      </p>
    </section>

    <div
      v-if="projects.length === 0"
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-6 py-12 text-center"
    >
      <FileArchive class="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
      <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">No projects available to export</h3>
      <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
        Create a project lineup from your channel presets first to export XMLTV feeds.
      </p>
      <div class="mt-4 flex items-center justify-center">
        <NuxtLink
          to="/projects"
          class="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
        >
          Open Projects
        </NuxtLink>
      </div>
    </div>

    <!-- Projects Export Section -->
    <section
      v-else
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Projects</h3>
        <span class="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">{{ projects.length }}</span>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-400">
              <th class="py-2.5 px-5">Project</th>
              <th class="py-2.5 px-4 text-right">Selected Channels</th>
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
                  :to="`/export/${project.slug}`"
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
                {{ project.selected_channels }} / {{ project.total_channels }}
              </td>
              <td class="py-3.5 px-5 text-right whitespace-nowrap">
                <div class="inline-flex items-center justify-end gap-1.5">
                  <NuxtLink
                    :to="`/export/${project.slug}`"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors"
                  >
                    <span>Preview &amp; Export</span>
                    <ArrowRight class="w-3.5 h-3.5" />
                  </NuxtLink>
                  <a
                    v-if="project.selected_channels > 0"
                    :href="getPublicXmlUrl(project.slug)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
                  >
                    <ExternalLink class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>View .xml</span>
                  </a>
                  <a
                    v-if="project.selected_channels > 0"
                    :href="`/api/projects/${project.slug}/export.xml`"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
                  >
                    <FileCode2 class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>.xml</span>
                  </a>
                  <a
                    v-if="project.selected_channels > 0"
                    :href="getPublicXmlGzUrl(project.slug)"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors"
                  >
                    <Download class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>.xml.gz</span>
                  </a>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
