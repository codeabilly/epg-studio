import type {
  Channel,
  ExportPreview,
  Preset,
  PresetChannel,
  PresetChannelOption,
  Programme,
  ProgrammeFilterMatchMode,
  Project,
  ProjectChannel,
  Source,
  UpdatePresetXmlResult,
} from '~/types/epg';

const pendingSaves = new Set<Promise<unknown>>();

function trackSave<T>(promise: Promise<T>): Promise<T> {
  pendingSaves.add(promise);
  promise.finally(() => {
    pendingSaves.delete(promise);
  });
  return promise;
}

export function createApi(fetcher: typeof $fetch = $fetch) {
  async function request<T>(url: string, options?: Parameters<typeof $fetch<T>>[1]): Promise<T> {
    try {
      return await fetcher<T>(url, options);
    } catch (err: unknown) {
      const e = err as {
        data?: { error?: unknown; message?: unknown; statusMessage?: unknown };
        statusMessage?: string;
        message?: string;
      };
      const apiError =
        typeof e?.data?.error === 'string'
          ? e.data.error
          : typeof e?.data?.message === 'string'
            ? e.data.message
            : typeof e?.data?.statusMessage === 'string'
              ? e.data.statusMessage
              : undefined;
      throw new Error(apiError || e?.statusMessage || e?.message || 'Request failed');
    }
  }

  return {
    async waitForPendingSaves(): Promise<void> {
      if (pendingSaves.size > 0) {
        await Promise.allSettled(Array.from(pendingSaves));
      }
    },

    // Sources
    async getSources(): Promise<Source[]> {
      const data = await request<{ sources: Source[] }>('/api/sources');
      return data.sources;
    },

    async addSource(
      url: string,
      name?: string,
      programmeFilter?: string,
      options?: {
        matchMode?: ProgrammeFilterMatchMode;
        caseSensitive?: boolean;
      },
    ): Promise<Source & { excludedProgrammesCount?: number }> {
      const data = await request<{ source: Source; excludedProgrammesCount?: number }>(
        '/api/sources',
        {
          method: 'POST',
          body: {
            url,
            name,
            ...(programmeFilter ? { programmeFilter } : {}),
            ...(options?.matchMode ? { programmeFilterMatchMode: options.matchMode } : {}),
            ...(options?.caseSensitive !== undefined
              ? { programmeFilterCaseSensitive: options.caseSensitive }
              : {}),
          },
        },
      );
      return {
        ...data.source,
        excludedProgrammesCount: data.excludedProgrammesCount,
      };
    },

    async importXml(
      name: string,
      xmlContent: string,
      programmeFilter?: string,
      options?: {
        matchMode?: ProgrammeFilterMatchMode;
        caseSensitive?: boolean;
      },
    ): Promise<Source & { excludedProgrammesCount?: number }> {
      const data = await request<{ source: Source; excludedProgrammesCount?: number }>(
        '/api/sources/import-xml',
        {
          method: 'POST',
          body: {
            name,
            xmlContent,
            ...(programmeFilter ? { programmeFilter } : {}),
            ...(options?.matchMode ? { programmeFilterMatchMode: options.matchMode } : {}),
            ...(options?.caseSensitive !== undefined
              ? { programmeFilterCaseSensitive: options.caseSensitive }
              : {}),
          },
        },
      );
      return {
        ...data.source,
        excludedProgrammesCount: data.excludedProgrammesCount,
      };
    },

    async refreshSource(
      id: string,
    ): Promise<Source & { excludedProgrammesCount?: number }> {
      const data = await request<{ source: Source; excludedProgrammesCount?: number }>(
        `/api/sources/${id}/refresh`,
        {
          method: 'POST',
        },
      );
      return {
        ...data.source,
        excludedProgrammesCount: data.excludedProgrammesCount,
      };
    },

    async getSourceWebhook(): Promise<{
      configured: boolean;
      endpointPath: string;
      tokenPrefix: string | null;
      createdAt: string | null;
      lastUsedAt: string | null;
    }> {
      return request('/api/sources/webhook');
    },

    async rotateSourceWebhook(): Promise<{
      configured: boolean;
      endpointPath: string;
      token: string;
      tokenPrefix: string;
      createdAt: string;
      lastUsedAt: string | null;
    }> {
      return request('/api/sources/webhook', { method: 'POST' });
    },

    async revokeSourceWebhook(): Promise<{ revoked: boolean }> {
      return request('/api/sources/webhook', { method: 'DELETE' });
    },

    async updateSourceFilter(
      id: string,
      programmeFilter: string | null,
      options?: {
        matchMode?: ProgrammeFilterMatchMode;
        caseSensitive?: boolean;
        applyToExisting?: boolean;
      },
    ): Promise<Source & { excludedProgrammesCount?: number }> {
      const data = await request<{ source: Source; excludedProgrammesCount?: number }>(
        `/api/sources/${id}`,
        {
          method: 'PATCH',
          body: {
            programmeFilter,
            programmeFilterMatchMode: options?.matchMode ?? 'contains',
            programmeFilterCaseSensitive: options?.caseSensitive === true,
            applyToExisting: options?.applyToExisting !== false,
          },
        },
      );
      return {
        ...data.source,
        excludedProgrammesCount: data.excludedProgrammesCount,
      };
    },

    async deleteSource(id: string): Promise<void> {
      await request(`/api/sources/${id}`, { method: 'DELETE' });
    },

    // Channels & Programmes
    async getChannels(
      sourceId?: string | null,
      query?: string,
      options?: { includeNowPlaying?: boolean },
    ): Promise<Channel[]> {
      const params = new URLSearchParams();
      if (sourceId) params.set('sourceId', sourceId);
      if (query) params.set('q', query);
      if (options?.includeNowPlaying) params.set('includeNowPlaying', '1');
      const qs = params.toString();
      const data = await request<{ channels: Channel[] }>(`/api/channels${qs ? `?${qs}` : ''}`);
      return data.channels;
    },

    async getProgrammes(
      sourceId: string,
      channelXmlId: string,
      options?: { onlyFuture?: boolean },
    ): Promise<Programme[]> {
      const params = new URLSearchParams({
        sourceId,
        channelXmlId,
        limit: '200',
      });
      if (options?.onlyFuture) {
        params.set('onlyFuture', '1');
      }
      const data = await request<{ programmes: Programme[] }>(`/api/programmes?${params.toString()}`);
      return data.programmes;
    },

    // Presets
    async getPresets(): Promise<Preset[]> {
      const data = await request<{ presets: Preset[] }>('/api/presets');
      return data.presets;
    },

    async createPreset(payload: {
      name: string;
      description?: string;
      sourceId?: string | null;
      xmlUrl?: string;
      xmlContent?: string;
      xmlFileName?: string;
    }): Promise<Preset> {
      const data = await request<{ preset: Preset }>('/api/presets', {
        method: 'POST',
        body: {
          name: payload.name,
          description: payload.description,
          ...(payload.sourceId ? { sourceId: payload.sourceId } : {}),
          ...(payload.xmlUrl ? { xmlUrl: payload.xmlUrl } : {}),
          ...(payload.xmlContent !== undefined ? { xmlContent: payload.xmlContent } : {}),
          ...(payload.xmlFileName ? { xmlFileName: payload.xmlFileName } : {}),
        },
      });
      return data.preset;
    },

    async updatePreset(id: string, payload: { name?: string; description?: string }): Promise<Preset> {
      const data = await request<{ preset: Preset }>(`/api/presets/${id}`, {
        method: 'PATCH',
        body: payload,
      });
      return data.preset;
    },

    async deletePreset(id: string): Promise<void> {
      await request(`/api/presets/${id}`, { method: 'DELETE' });
    },

    async deletePresets(ids: string[]): Promise<{ deleted: number }> {
      return request<{ deleted: number }>('/api/presets/delete', {
        method: 'POST',
        body: { ids },
      });
    },

    async duplicatePreset(id: string, name?: string): Promise<Preset> {
      const data = await request<{ preset: Preset }>(`/api/presets/${id}/duplicate`, {
        method: 'POST',
        body: { name },
      });
      return data.preset;
    },

    async updatePresetFromXml(
      id: string,
      xmlContent: string,
      options?: { dryRun?: boolean; removeMissing?: boolean },
    ): Promise<UpdatePresetXmlResult> {
      return request<UpdatePresetXmlResult>(`/api/presets/${id}/update-xml`, {
        method: 'POST',
        body: {
          xmlContent,
          dryRun: options?.dryRun === true,
          removeMissing: options?.removeMissing === true,
        },
      });
    },

    async getPresetChannels(presetId: string): Promise<{ preset: Preset; channels: PresetChannel[] }> {
      return request(`/api/presets/${presetId}/channels`);
    },

    async addPresetChannels(
      presetId: string,
      items: Array<{
        output_channel_id: string;
        output_display_name: string;
        output_icon_url?: string | null;
        sources: Array<{
          source_id: string;
          channel_xml_id: string;
        }>;
        is_selected?: boolean;
      }>,
    ): Promise<{ added: number }> {
      return trackSave(
        request(`/api/presets/${presetId}/channels`, {
          method: 'POST',
          body: { items },
        }),
      );
    },

    async updatePresetChannel(
      presetId: string,
      channelRowId: string,
      patch: Partial<{
        output_channel_id: string;
        output_display_name: string;
        output_icon_url: string | null;
        sources: Array<{
          source_id: string;
          channel_xml_id: string;
        }>;
        is_selected: boolean;
        sort_order: number;
      }>,
    ): Promise<void> {
      await trackSave(
        request(`/api/presets/${presetId}/channels/${channelRowId}`, {
          method: 'PATCH',
          body: patch,
        }),
      );
    },

    async bulkSelectPresetChannels(
      presetId: string,
      isSelected: boolean,
      ids?: string[],
    ): Promise<void> {
      await trackSave(
        request(`/api/presets/${presetId}/channels/select`, {
          method: 'POST',
          body: { is_selected: isSelected, ids },
        }),
      );
    },

    async removePresetChannel(presetId: string, channelRowId: string): Promise<void> {
      await trackSave(
        request(`/api/presets/${presetId}/channels/${channelRowId}`, {
          method: 'DELETE',
        }),
      );
    },

    async removePresetChannels(presetId: string, ids: string[]): Promise<{ deleted: number }> {
      return trackSave(
        request(`/api/presets/${presetId}/channels/delete`, {
          method: 'POST',
          body: { ids },
        }),
      );
    },

    async movePresetChannels(
      presetId: string,
      ids: string[],
      targetPresetId: string,
    ): Promise<{ moved: number; targetPreset: { id: string; slug: string; name: string } }> {
      return trackSave(
        request(`/api/presets/${presetId}/channels/move`, {
          method: 'POST',
          body: { ids, targetPresetId },
        }),
      );
    },

    async getAllPresetChannels(presetId?: string | null, query?: string): Promise<PresetChannelOption[]> {
      const params = new URLSearchParams();
      if (presetId) params.set('presetId', presetId);
      if (query) params.set('q', query);
      const qs = params.toString();
      const data = await request<{ channels: PresetChannelOption[] }>(
        `/api/preset-channels${qs ? `?${qs}` : ''}`,
      );
      return data.channels;
    },

    // Projects
    async getProjects(): Promise<Project[]> {
      const data = await request<{ projects: Project[] }>('/api/projects');
      return data.projects;
    },

    async createProject(payload: {
      name: string;
      description?: string;
      presetId?: string | null;
      presetIds?: string[];
      xmlContent?: string;
    }): Promise<Project> {
      const data = await request<{ project: Project }>('/api/projects', {
        method: 'POST',
        body: {
          name: payload.name,
          description: payload.description,
          ...(payload.presetId ? { presetId: payload.presetId } : {}),
          ...(payload.presetIds && payload.presetIds.length > 0 ? { presetIds: payload.presetIds } : {}),
          ...(payload.xmlContent !== undefined ? { xmlContent: payload.xmlContent } : {}),
        },
      });
      return data.project;
    },

    async updateProject(id: string, payload: { name?: string; description?: string }): Promise<Project> {
      const data = await request<{ project: Project }>(`/api/projects/${id}`, {
        method: 'PATCH',
        body: payload,
      });
      return data.project;
    },

    async deleteProject(id: string): Promise<void> {
      await request(`/api/projects/${id}`, { method: 'DELETE' });
    },

    async duplicateProject(id: string, name?: string): Promise<Project> {
      const data = await request<{ project: Project }>(`/api/projects/${id}/duplicate`, {
        method: 'POST',
        body: { name },
      });
      return data.project;
    },

    async updateProjectFromXml(
      id: string,
      xmlContent: string,
      options?: { dryRun?: boolean; removeMissing?: boolean },
    ): Promise<UpdatePresetXmlResult> {
      return request<UpdatePresetXmlResult>(`/api/projects/${id}/update-xml`, {
        method: 'POST',
        body: {
          xmlContent,
          dryRun: options?.dryRun === true,
          removeMissing: options?.removeMissing === true,
        },
      });
    },

    async getProjectChannels(projectId: string): Promise<{ project: Project; channels: ProjectChannel[] }> {
      return request(`/api/projects/${projectId}/channels`);
    },

    async addProjectChannels(
      projectId: string,
      items: Array<{
        output_channel_id: string;
        output_display_name: string;
        output_icon_url?: string | null;
        preset_channel_ids: string[];
        is_selected?: boolean;
      }>,
    ): Promise<{ added: number }> {
      return trackSave(
        request(`/api/projects/${projectId}/channels`, {
          method: 'POST',
          body: { items },
        }),
      );
    },

    async updateProjectChannel(
      projectId: string,
      channelRowId: string,
      patch: Partial<{
        output_channel_id: string;
        output_display_name: string;
        output_icon_url: string | null;
        preset_channel_ids: string[];
        is_selected: boolean;
        sort_order: number;
      }>,
    ): Promise<void> {
      await trackSave(
        request(`/api/projects/${projectId}/channels/${channelRowId}`, {
          method: 'PATCH',
          body: patch,
        }),
      );
    },

    async bulkSelectProjectChannels(
      projectId: string,
      isSelected: boolean,
      ids?: string[],
    ): Promise<void> {
      await trackSave(
        request(`/api/projects/${projectId}/channels/select`, {
          method: 'POST',
          body: { is_selected: isSelected, ids },
        }),
      );
    },

    async removeProjectChannel(projectId: string, channelRowId: string): Promise<void> {
      await trackSave(
        request(`/api/projects/${projectId}/channels/${channelRowId}`, {
          method: 'DELETE',
        }),
      );
    },

    // Export
    async getProjectExportPreview(projectId: string, channelIds?: string[]): Promise<ExportPreview> {
      const params = new URLSearchParams();
      if (channelIds && channelIds.length > 0) {
        params.set('channelIds', channelIds.join(','));
      }
      const qs = params.toString();
      return request(`/api/projects/${projectId}/preview${qs ? `?${qs}` : ''}`);
    },
  };
}

export const api = createApi($fetch);
