import { and, eq } from 'drizzle-orm';
import { db } from '../../../../db';
import {
  presetChannels,
  presetChannelSources,
  presets as presetsTable,
} from '../../../../schema';
import {
  assertOwnedSources,
  hydratePresetChannels,
  parseUuid,
  resolvePreset,
  sanitizeIconUrl,
} from '../../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const rawPresetParam = getRouterParam(event, 'id');
  const channelRowId = parseUuid(getRouterParam(event, 'channelRowId'));
  if (!rawPresetParam || !rawPresetParam.trim() || !channelRowId) {
    setResponseStatus(event, 400);
    return { error: 'Invalid preset or channel ID.' };
  }

  const preset = resolvePreset(rawPresetParam, user.id);
  if (!preset) {
    setResponseStatus(event, 404);
    return { error: 'Preset not found.' };
  }
  const presetId = preset.id;

  const existing = db
    .select()
    .from(presetChannels)
    .where(and(eq(presetChannels.id, channelRowId), eq(presetChannels.preset_id, presetId)))
    .get();

  if (!existing) {
    setResponseStatus(event, 404);
    return { error: 'Preset channel entry not found.' };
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

  let nextSources: Array<{ source_id: string; channel_xml_id: string }> | null = null;
  if (Array.isArray(body?.sources)) {
    nextSources = [];
    for (const s of body.sources) {
      if (!s || typeof s !== 'object') continue;
      const obj = s as Record<string, unknown>;
      const sourceId = parseUuid(obj.source_id);
      const xmlId = typeof obj.channel_xml_id === 'string' ? obj.channel_xml_id.trim() : '';
      if (sourceId && xmlId) {
        nextSources.push({ source_id: sourceId, channel_xml_id: xmlId });
      }
    }
    if (nextSources.length === 0) {
      setResponseStatus(event, 400);
      return { error: 'A preset channel must keep at least one source entry.' };
    }
  }

  try {
    if (nextSources) {
      assertOwnedSources(
        db,
        nextSources.map((s) => s.source_id),
        user.id,
      );
    }

    db.transaction((tx) => {
      tx.update(presetChannels)
        .set({
          output_channel_id: outputChannelId,
          output_display_name: outputDisplayName,
          output_icon_url: outputIconUrl,
          is_selected: isSelected,
          sort_order: sortOrder,
        })
        .where(and(eq(presetChannels.id, channelRowId), eq(presetChannels.preset_id, presetId)))
        .run();

      if (nextSources) {
        tx.delete(presetChannelSources)
          .where(eq(presetChannelSources.preset_channel_id, channelRowId))
          .run();

        tx.insert(presetChannelSources)
          .values(
            nextSources.map((src, idx) => ({
              preset_channel_id: channelRowId,
              source_id: src.source_id,
              channel_xml_id: src.channel_xml_id,
              priority: idx,
            })),
          )
          .run();
      }

      tx.update(presetsTable)
        .set({ updated_at: new Date().toISOString() })
        .where(eq(presetsTable.id, presetId))
        .run();
    });

    const updated = hydratePresetChannels(presetId, user.id).find((c) => c.id === channelRowId);
    return { channel: updated };
  } catch (err) {
    setResponseStatus(event, 400);
    return {
      error: err instanceof Error ? err.message : 'Failed to update preset channel.',
    };
  }
});
