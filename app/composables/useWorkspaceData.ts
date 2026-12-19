import type { Preset, Project, Source } from '~/types/epg';

export function useWorkspaceData() {
  const api = useApi();
  const { user, loggedIn } = useUserSession();

  const sources = useState<Source[]>('epg-sources', () => []);
  const presets = useState<Preset[]>('epg-presets', () => []);
  const projects = useState<Project[]>('epg-projects', () => []);
  const loadingSources = useState<boolean>('epg-sources-loading', () => false);
  const loadingPresets = useState<boolean>('epg-presets-loading', () => false);
  const loadingProjects = useState<boolean>('epg-projects-loading', () => false);
  const workspaceUserId = useState<string | null>('epg-workspace-user-id', () => null);

  const totalChannels = computed(() =>
    sources.value.reduce((acc, s) => acc + s.channel_count, 0),
  );
  const totalProgrammes = computed(() =>
    sources.value.reduce((acc, s) => acc + s.programme_count, 0),
  );

  function clearWorkspaceData() {
    sources.value = [];
    presets.value = [];
    projects.value = [];
    workspaceUserId.value = null;
  }

  async function refreshSources() {
    if (!loggedIn.value) {
      sources.value = [];
      return;
    }
    loadingSources.value = true;
    try {
      sources.value = await api.getSources();
      workspaceUserId.value = user.value?.id ?? null;
    } finally {
      loadingSources.value = false;
    }
  }

  async function refreshPresets() {
    if (!loggedIn.value) {
      presets.value = [];
      return;
    }
    loadingPresets.value = true;
    try {
      presets.value = await api.getPresets();
      workspaceUserId.value = user.value?.id ?? null;
    } finally {
      loadingPresets.value = false;
    }
  }

  async function refreshProjects() {
    if (!loggedIn.value) {
      projects.value = [];
      return;
    }
    loadingProjects.value = true;
    try {
      projects.value = await api.getProjects();
      workspaceUserId.value = user.value?.id ?? null;
    } finally {
      loadingProjects.value = false;
    }
  }

  async function refreshAll() {
    if (!loggedIn.value) {
      clearWorkspaceData();
      return;
    }
    await Promise.all([refreshSources(), refreshPresets(), refreshProjects()]);
  }

  return {
    sources,
    presets,
    projects,
    loadingSources,
    loadingPresets,
    loadingProjects,
    workspaceUserId,
    totalChannels,
    totalProgrammes,
    clearWorkspaceData,
    refreshSources,
    refreshPresets,
    refreshProjects,
    refreshAll,
  };
}
