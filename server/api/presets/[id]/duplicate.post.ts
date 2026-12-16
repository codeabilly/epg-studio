import { asc, eq } from 'drizzle-orm';
import { db } from '../../../db';
import {
  presetChannels,
  presetChannelSources,
  presets as presetsTable,
} from '../../../schema';
import { generateUniquePresetSlug, resolvePreset } from '../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const rawParam = getRouterParam(event, 'id');
  if (!rawParam || !rawParam.trim()) {
    setResponseStatus(event, 400);
    return { error: 'Invalid preset ID or slug.' };
  }

  const existing = resolvePreset(rawParam, user.id);
  if (!existing) {
    setResponseStatus(event, 404);
    return { error: 'Preset not found.' };
  }
  const presetId = existing.id;

  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const requestedName = typeof body?.name === 'string' ? body.name.trim() : '';
  const newName = requestedName || `${existing.name} (Copy)`;
  const now = new Date().toISOString();

  try {
    const preset = db.transaction((tx) => {
      const slug = generateUniquePresetSlug(tx, newName);
      const created = tx
        .insert(presetsTable)
        .values({
          user_id: user.id,
          name: newName,
          slug,
          description: existing.description,
          created_at: now,
          updated_at: now,
        })
        .returning()
        .get();

      const channelsToCopy = tx
        .select()
        .from(presetChannels)
        .where(eq(presetChannels.preset_id, presetId))
        .orderBy(asc(presetChannels.sort_order), asc(presetChannels.id))
        .all();

      let selectedCount = 0;
      for (const ch of channelsToCopy) {
        if (ch.is_selected === 1) selectedCount++;
        const insertedChannel = tx
          .insert(presetChannels)
          .values({
            preset_id: created.id,
            output_channel_id: ch.output_channel_id,
            output_display_name: ch.output_display_name,
            output_icon_url: ch.output_icon_url,
            is_selected: ch.is_selected,
            sort_order: ch.sort_order,
          })
          .returning()
          .get();

        const chSources = tx
          .select({
            source_id: presetChannelSources.source_id,
            channel_xml_id: presetChannelSources.channel_xml_id,
            priority: presetChannelSources.priority,
          })
          .from(presetChannelSources)
          .where(eq(presetChannelSources.preset_channel_id, ch.id))
          .orderBy(asc(presetChannelSources.priority), asc(presetChannelSources.id))
          .all();

        if (chSources.length > 0) {
          tx.insert(presetChannelSources)
            .values(
              chSources.map((s) => ({
                preset_channel_id: insertedChannel.id,
                source_id: s.source_id,
                channel_xml_id: s.channel_xml_id,
                priority: s.priority,
              })),
            )
            .run();
        }
      }

      return {
        ...created,
        total_channels: channelsToCopy.length,
        selected_channels: selectedCount,
      };
    });

    setResponseStatus(event, 201);
    return { preset };
  } catch (err) {
    setResponseStatus(event, 500);
    return {
      error: err instanceof Error ? err.message : 'Failed to duplicate preset.',
    };
  }
});
