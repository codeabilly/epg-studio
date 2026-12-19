<script setup lang="ts">
import {
  Database,
  Download,
  FileOutput,
  FolderKanban,
  FolderSearch,
  Layers,
  LogOut,
  Menu,
  Moon,
  Sun,
  User as UserIcon,
  X,
} from 'lucide-vue-next';
import { formatNumber } from '~/utils/format';

const route = useRoute();
const { setTheme } = useTheme();
const { user, loggedIn, signOut } = useUserSession();
const {
  sources,
  presets,
  projects,
  workspaceUserId,
  totalChannels,
  totalProgrammes,
  refreshAll,
  clearWorkspaceData,
} = useWorkspaceData();

const mobileNavOpen = ref(false);
const signingOut = ref(false);

await useAsyncData('workspace-bootstrap', async () => {
  if (!loggedIn.value) {
    clearWorkspaceData();
    return false;
  }
  await refreshAll();
  return true;
});

watch(
  () => user.value?.id ?? null,
  async (nextUserId) => {
    if (signingOut.value) return;
    if (!nextUserId || !loggedIn.value) {
      clearWorkspaceData();
      return;
    }
    if (nextUserId !== workspaceUserId.value) {
      await refreshAll();
    }
  },
);

async function handleSignOut() {
  if (signingOut.value) return;
  signingOut.value = true;
  try {
    await signOut({
      onSuccess: async () => {
        clearWorkspaceData();
        await navigateTo('/login', { replace: true });
      },
    });
    clearWorkspaceData();
  } finally {
    signingOut.value = false;
  }
}

watch(
  () => route.fullPath,
  () => {
    mobileNavOpen.value = false;
  },
);

const currentSection = computed(() => {
  const path = route.path;
  if (path.startsWith('/explorer')) return 'explorer';
  if (path.startsWith('/presets')) return 'presets';
  if (path.startsWith('/projects')) return 'projects';
  if (path.startsWith('/export')) return 'export';
  return 'sources';
});

const sectionLabel = computed(() => {
  switch (currentSection.value) {
    case 'sources':
      return 'Sources';
    case 'explorer':
      return 'Channel Explorer';
    case 'presets':
      return 'Channel Presets';
    case 'projects':
      return 'Projects';
    case 'export':
      return 'Export XML & GZ';
  }
});

const activeRouteSlug = computed<string | null>(() => {
  const raw = route.params.id;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  return raw.trim();
});

const activeRouteProject = computed(() => {
  const slugOrId = activeRouteSlug.value;
  if (!slugOrId) return null;
  return projects.value.find((p) => p.id === slugOrId || p.slug === slugOrId) ?? null;
});

const activeExportPath = computed(() => {
  if (currentSection.value === 'projects' && activeRouteSlug.value) {
    const slug = activeRouteProject.value?.slug ?? activeRouteSlug.value;
    return `/export/${slug}`;
  }
  const firstProject = projects.value[0];
  if (firstProject) {
    return `/export/${firstProject.slug}`;
  }
  return '/export';
});

const activeConfigurePath = computed(() => {
  if (currentSection.value === 'export' && activeRouteProject.value) {
    return `/projects/${activeRouteProject.value.slug}`;
  }
  return '/projects';
});

const activeConfigureLabel = computed(() => {
  if (currentSection.value === 'export' && activeRouteProject.value) {
    return 'Edit Project';
  }
  return 'Edit Projects';
});
</script>

<template>
  <div class="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
    <!-- Mobile Sidebar Backdrop -->
    <div
      v-if="mobileNavOpen"
      class="fixed inset-0 z-40 bg-slate-900/50 dark:bg-black/60 lg:hidden"
      @click="mobileNavOpen = false"
    ></div>

    <!-- Sidebar -->
    <aside
      class="fixed inset-y-0 left-0 z-50 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-150 lg:static lg:translate-x-0"
      :class="mobileNavOpen ? 'translate-x-0' : '-translate-x-full'"
    >
      <div class="h-14 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
        <NuxtLink
          to="/sources"
          class="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          EPG Studio
        </NuxtLink>
        <button
          type="button"
          class="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 lg:hidden"
          aria-label="Close navigation"
          @click="mobileNavOpen = false"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <nav class="p-3 space-y-1 flex-1" aria-label="Workspace navigation">
        <NuxtLink
          to="/sources"
          class="w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap"
          :class="
            currentSection === 'sources'
              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/60'
          "
        >
          <span class="flex items-center gap-2.5">
            <Database class="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>Sources</span>
          </span>
          <span class="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">{{
            sources.length
          }}</span>
        </NuxtLink>

        <NuxtLink
          to="/explorer"
          class="w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap"
          :class="
            currentSection === 'explorer'
              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/60'
          "
        >
          <span class="flex items-center gap-2.5">
            <FolderSearch class="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>Channel Explorer</span>
          </span>
          <span class="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">{{
            totalChannels
          }}</span>
        </NuxtLink>

        <NuxtLink
          to="/presets"
          class="w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap"
          :class="
            currentSection === 'presets'
              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/60'
          "
        >
          <span class="flex items-center gap-2.5">
            <Layers class="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>Channel Presets</span>
          </span>
          <span class="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">{{
            presets.length
          }}</span>
        </NuxtLink>

        <NuxtLink
          to="/projects"
          class="w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap"
          :class="
            currentSection === 'projects'
              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/60'
          "
        >
          <span class="flex items-center gap-2.5">
            <FolderKanban class="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>Projects</span>
          </span>
          <span class="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">{{
            projects.length
          }}</span>
        </NuxtLink>

        <NuxtLink
          to="/export"
          class="w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap"
          :class="
            currentSection === 'export'
              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/60'
          "
        >
          <span class="flex items-center gap-2.5">
            <FileOutput class="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>Export XML / GZ</span>
          </span>
        </NuxtLink>
      </nav>

      <!-- Appearance Theme Switcher (pure dark:* variant active state prevents SSR hydration mismatch) -->
      <div class="px-4 py-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
        <div class="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">Theme</div>
        <div
          class="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
          role="group"
          aria-label="Color theme"
        >
          <button
            type="button"
            class="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap bg-white text-slate-900 shadow-xs dark:bg-transparent dark:text-slate-400 dark:shadow-none dark:hover:text-slate-200"
            @click="setTheme('light')"
          >
            <Sun class="w-3.5 h-3.5" />
            <span>Light</span>
          </button>
          <button
            type="button"
            class="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap text-slate-600 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-100 dark:shadow-xs"
            @click="setTheme('dark')"
          >
            <Moon class="w-3.5 h-3.5" />
            <span>Dark</span>
          </button>
        </div>
      </div>

      <!-- SQLite Storage Summary -->
      <div class="p-4 border-t border-slate-200 dark:border-slate-800 text-xs space-y-2 shrink-0">
        <div class="font-medium text-slate-700 dark:text-slate-300">SQLite Store</div>
        <div class="flex items-center justify-between text-slate-500 dark:text-slate-400">
          <span>Channels</span>
          <span class="font-mono text-slate-800 dark:text-slate-200 tabular-nums">{{
            formatNumber(totalChannels)
          }}</span>
        </div>
        <div class="flex items-center justify-between text-slate-500 dark:text-slate-400">
          <span>Programmes</span>
          <span class="font-mono text-slate-800 dark:text-slate-200 tabular-nums">{{
            formatNumber(totalProgrammes)
          }}</span>
        </div>
      </div>

      <!-- Signed-in Author & Sign Out -->
      <div v-if="user" class="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-8 h-8 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
            <UserIcon class="w-4 h-4 text-slate-600 dark:text-slate-300" />
          </div>
          <div class="min-w-0 flex-1">
            <div class="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
              {{ user.name || 'Signed in' }}
            </div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate" :title="user.email">
              {{
                user.displayUsername || user.username
                  ? `@${user.displayUsername || user.username}`
                  : user.email
              }}
            </div>
          </div>
        </div>
        <button
          type="button"
          :disabled="signingOut"
          class="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors disabled:opacity-50 whitespace-nowrap"
          @click="handleSignOut"
        >
          <LogOut class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span>{{ signingOut ? 'Signing out...' : 'Sign Out' }}</span>
        </button>
      </div>
    </aside>

    <!-- Main Workspace -->
    <div class="flex-1 min-w-0 flex flex-col">
      <!-- Top Bar -->
      <header class="h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-8 shrink-0">
        <div class="flex items-center gap-3 min-w-0">
          <button
            type="button"
            class="p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 lg:hidden"
            aria-label="Open navigation"
            @click="mobileNavOpen = true"
          >
            <Menu class="w-5 h-5" />
          </button>
          <div class="flex items-center gap-2 text-sm truncate">
            <span class="text-slate-500 dark:text-slate-400 whitespace-nowrap">Workspace</span>
            <span class="text-slate-300 dark:text-slate-700" aria-hidden="true">/</span>
            <h1 class="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{{
              sectionLabel
            }}</h1>
          </div>
        </div>

        <div class="flex items-center shrink-0">
          <NuxtLink
            v-if="currentSection !== 'export'"
            :to="activeExportPath"
            class="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Download class="w-3.5 h-3.5" />
            <span>Export XML / GZ</span>
          </NuxtLink>
          <NuxtLink
            v-else
            :to="activeConfigurePath"
            class="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <FolderKanban v-if="activeConfigureLabel.includes('Project')" class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <Layers v-else class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>{{ activeConfigureLabel }}</span>
          </NuxtLink>
        </div>
      </header>

      <!-- Main Viewport -->
      <main class="flex-1 p-4 sm:p-6 max-w-[1360px] w-full mx-auto">
        <slot />
      </main>
    </div>
  </div>
</template>
