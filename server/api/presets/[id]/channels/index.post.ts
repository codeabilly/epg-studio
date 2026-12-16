import { eq, max } from 'drizzle-orm';
import { db } from '../../../../db';
import {
  presetChannels,
  presetChannelSources,
  presets as presetsTable,
} from '../../../../schema';
import {
  assertOwnedSources,
  normalizeSourceInputList,
  resolvePreset,
  sanitizeIconUrl,
} from '../../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const rawParam = getRouterParam(event, 'id');
  if (!rawParam || !rawParam.trim()) {
    setResponseStatus(event, 400);
    return { error: 'Invalid preset ID or slug.' };
  }

  const preset = resolvePreset(rawParam, user.id);
  if (!preset) {
    setResponseStatus(event, 404);
    return { error: 'Preset not found.' };
  }
  const presetId = preset.id;

  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) {
    setResponseStatus(event, 400);
    return { error: 'Provide at least one channel mapping to add.' };
  }

  const maxOrderRow = db
    .select({ max_order: max(presetChannels.sort_order) })
    .from(presetChannels)
    .where(eq(presetChannels.preset_id, presetId))
    .get();
  let nextOrder = (maxOrderRow?.max_order ?? 0) + 1;

  try {
    const parsedItems = items.map((rawItem) => {
      const item = (rawItem && typeof rawItem === 'object' ? rawItem : {}) as Record<
        string,
        unknown
      >;
      const sourceList = normalizeSourceInputList(item);
      if (sourceList.length === 0) {
        throw new Error('Each channel entry requires at least one source channel.');
      }
      return { item, sourceList };
    });

    assertOwnedSources(
      db,
      parsedItems.flatMap((entry) => entry.sourceList.map((s) => s.source_id)),
      user.id,
    );

    const insertedIds = db.transaction((tx) => {
      const ids: string[] = [];

      for (const { item, sourceList } of parsedItems) {
        const firstSource = sourceList[0]!;

        const outputChannelId =
          typeof item.output_channel_id === 'string' && item.output_channel_id.trim()
            ? item.output_channel_id.trim()
            : firstSource.channel_xml_id;
        const outputDisplayName =
          typeof item.output_display_name === 'string' && item.output_display_name.trim()
            ? item.output_display_name.trim()
            : outputChannelId;
        const outputIconUrl = sanitizeIconUrl(item.output_icon_url);
        const isSelected = item.is_selected === false || item.is_selected === 0 ? 0 : 1;

        const insertedChannel = tx
          .insert(presetChannels)
          .values({
            preset_id: presetId,
            output_channel_id: outputChannelId,
            output_display_name: outputDisplayName,
            output_icon_url: outputIconUrl,
            is_selected: isSelected,
            sort_order: nextOrder++,
          })
          .returning()
          .get();

        ids.push(insertedChannel.id);

        tx.insert(presetChannelSources)
          .values(
            sourceList.map((src, idx) => ({
              preset_channel_id: insertedChannel.id,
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

      return ids;
    });

    setResponseStatus(event, 201);
    return { added: insertedIds.length, ids: insertedIds };
  } catch (err) {
    setResponseStatus(event, 400);
    return {
      error: err instanceof Error ? err.message : 'Failed to add channels to preset.',
    };
  }
});
