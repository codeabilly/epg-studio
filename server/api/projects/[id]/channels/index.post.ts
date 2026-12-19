import { eq, inArray, max } from 'drizzle-orm';
import { db } from '../../../../db';
import {
  presetChannels,
  projectChannelPresets,
  projectChannels,
  projects as projectsTable,
} from '../../../../schema';
import {
  assertOwnedPresetChannels,
  normalizePresetChannelInputList,
  resolveProject,
  sanitizeIconUrl,
} from '../../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const rawParam = getRouterParam(event, 'id');
  if (!rawParam || !rawParam.trim()) {
    setResponseStatus(event, 400);
    return { error: 'Invalid project ID or slug.' };
  }

  const project = resolveProject(rawParam, user.id);
  if (!project) {
    setResponseStatus(event, 404);
    return { error: 'Project not found.' };
  }
  const projectId = project.id;

  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) {
    setResponseStatus(event, 400);
    return { error: 'Provide at least one channel mapping to add.' };
  }

  const maxOrderRow = db
    .select({ max_order: max(projectChannels.sort_order) })
    .from(projectChannels)
    .where(eq(projectChannels.project_id, projectId))
    .get();
  let nextOrder = (maxOrderRow?.max_order ?? 0) + 1;

  try {
    const parsedItems = items.map((rawItem) => {
      const item = (rawItem && typeof rawItem === 'object' ? rawItem : {}) as Record<
        string,
        unknown
      >;
      const presetChannelIds = normalizePresetChannelInputList(item);
      if (presetChannelIds.length === 0) {
        throw new Error('Each project channel requires at least one preset channel fallback.');
      }
      return { item, presetChannelIds };
    });

    const allPresetChannelIds = Array.from(
      new Set(parsedItems.flatMap((entry) => entry.presetChannelIds)),
    );
    assertOwnedPresetChannels(db, allPresetChannelIds, user.id);

    const pcMetaRows = db
      .select({
        id: presetChannels.id,
        output_channel_id: presetChannels.output_channel_id,
        output_display_name: presetChannels.output_display_name,
        output_icon_url: presetChannels.output_icon_url,
      })
      .from(presetChannels)
      .where(inArray(presetChannels.id, allPresetChannelIds))
      .all();
    const pcMetaMap = new Map(pcMetaRows.map((r) => [r.id, r]));

    const insertedIds = db.transaction((tx) => {
      const ids: string[] = [];

      for (const { item, presetChannelIds } of parsedItems) {
        const firstPc = pcMetaMap.get(presetChannelIds[0]!);

        const outputChannelId =
          typeof item.output_channel_id === 'string' && item.output_channel_id.trim()
            ? item.output_channel_id.trim()
            : firstPc?.output_channel_id || 'channel';
        const outputDisplayName =
          typeof item.output_display_name === 'string' && item.output_display_name.trim()
            ? item.output_display_name.trim()
            : firstPc?.output_display_name || outputChannelId;
        const outputIconUrl =
          item.output_icon_url !== undefined
            ? sanitizeIconUrl(item.output_icon_url)
            : firstPc?.output_icon_url ?? null;
        const isSelected = item.is_selected === false || item.is_selected === 0 ? 0 : 1;

        const insertedChannel = tx
          .insert(projectChannels)
          .values({
            project_id: projectId,
            output_channel_id: outputChannelId,
            output_display_name: outputDisplayName,
            output_icon_url: outputIconUrl,
            is_selected: isSelected,
            sort_order: nextOrder++,
          })
          .returning()
          .get();

        ids.push(insertedChannel.id);

        tx.insert(projectChannelPresets)
          .values(
            presetChannelIds.map((presetChannelId, idx) => ({
              project_channel_id: insertedChannel.id,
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

      return ids;
    });

    setResponseStatus(event, 201);
    return { added: insertedIds.length, ids: insertedIds };
  } catch (err) {
    setResponseStatus(event, 400);
    return {
      error: err instanceof Error ? err.message : 'Failed to add channels to project.',
    };
  }
});
