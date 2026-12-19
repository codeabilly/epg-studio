import { and, eq } from 'drizzle-orm';
import { db } from '../../../../db';
import {
  projectChannelPresets,
  projectChannels,
  projects as projectsTable,
} from '../../../../schema';
import {
  assertOwnedPresetChannels,
  hydrateProjectChannels,
  normalizePresetChannelInputList,
  parseUuid,
  resolveProject,
  sanitizeIconUrl,
} from '../../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const rawProjectParam = getRouterParam(event, 'id');
  const channelRowId = parseUuid(getRouterParam(event, 'channelRowId'));
  if (!rawProjectParam || !rawProjectParam.trim() || !channelRowId) {
    setResponseStatus(event, 400);
    return { error: 'Invalid project or channel ID.' };
  }

  const project = resolveProject(rawProjectParam, user.id);
  if (!project) {
    setResponseStatus(event, 404);
    return { error: 'Project not found.' };
  }
  const projectId = project.id;

  const existing = db
    .select()
    .from(projectChannels)
    .where(and(eq(projectChannels.id, channelRowId), eq(projectChannels.project_id, projectId)))
    .get();

  if (!existing) {
    setResponseStatus(event, 404);
    return { error: 'Project channel entry not found.' };
  }

  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;

  const outputChannelId =
    typeof body?.output_channel_id === 'string' && body.output_channel_id.trim()
      ? body.output_channel_id.trim()
      : existing.output_channel_id;
  const outputDisplayName =
    typeof body?.output_display_name === 'string' && body.output_display_name.trim()
      ? body.output_display_name.trim()
      : existing.output_display_name;
  const outputIconUrl =
    body?.output_icon_url !== undefined
      ? sanitizeIconUrl(body.output_icon_url)
      : existing.output_icon_url;

  const isSelected =
    body?.is_selected !== undefined
      ? body.is_selected === true || body.is_selected === 1
        ? 1
        : 0
      : existing.is_selected;

  const sortOrder =
    typeof body?.sort_order === 'number' && Number.isFinite(body.sort_order)
      ? Math.trunc(body.sort_order)
      : existing.sort_order;

  const hasPresetListPatch =
    body?.presets !== undefined || body?.preset_channel_ids !== undefined;
  let nextPresetChannelIds: string[] | null = null;
  if (hasPresetListPatch) {
    nextPresetChannelIds = normalizePresetChannelInputList(body);
    if (nextPresetChannelIds.length === 0) {
      setResponseStatus(event, 400);
      return { error: 'A project channel must keep at least one preset fallback entry.' };
    }
  }

  try {
    if (nextPresetChannelIds) {
      assertOwnedPresetChannels(db, nextPresetChannelIds, user.id);
    }

    db.transaction((tx) => {
      tx.update(projectChannels)
        .set({
          output_channel_id: outputChannelId,
          output_display_name: outputDisplayName,
          output_icon_url: outputIconUrl,
          is_selected: isSelected,
          sort_order: sortOrder,
        })
        .where(and(eq(projectChannels.id, channelRowId), eq(projectChannels.project_id, projectId)))
        .run();

      if (nextPresetChannelIds) {
        tx.delete(projectChannelPresets)
          .where(eq(projectChannelPresets.project_channel_id, channelRowId))
          .run();

        tx.insert(projectChannelPresets)
          .values(
            nextPresetChannelIds.map((presetChannelId, idx) => ({
              project_channel_id: channelRowId,
              preset_channel_id: presetChannelId,
              priority: idx,
            })),
          )
          .run();
      }

      tx.update(projectsTable)
        .set({ updated_at: new Date().toISOString() })
        .where(eq(projectsTable.id, projectId))
        .run();
    });

    const updated = hydrateProjectChannels(projectId, user.id).find((c) => c.id === channelRowId);
    return { channel: updated };
  } catch (err) {
    setResponseStatus(event, 400);
    return {
      error: err instanceof Error ? err.message : 'Failed to update project channel.',
    };
  }
});
