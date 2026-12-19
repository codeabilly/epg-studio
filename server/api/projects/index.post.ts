import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db';
import {
  presetChannels,
  presets as presetsTable,
  projectChannelPresets,
  projectChannels,
  projects as projectsTable,
} from '../../schema';
import { generateUniqueProjectSlug, parseUuid } from '../../utils/epg';
import { extractXmltvChannels, type ExtractedXmltvChannel } from '../../xmltv';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const description = typeof body?.description === 'string' ? body.description.trim() : null;

  const hasPresetId =
    body?.presetId !== undefined && body?.presetId !== null && body?.presetId !== '';
  const presetId = hasPresetId ? parseUuid(body.presetId) : null;

  const hasPresetIds = Array.isArray(body?.presetIds) && body.presetIds.length > 0;
  const presetIds = hasPresetIds
    ? Array.from(
        new Set(
          (body.presetIds as unknown[])
            .map((id) => parseUuid(id))
            .filter((v): v is string => v !== null),
        ),
      )
    : [];

  const rawXmlContent = typeof body?.xmlContent === 'string' ? body.xmlContent : '';
  const hasXmlContent = rawXmlContent.trim().length > 0;

  if (!name) {
    setResponseStatus(event, 400);
    return { error: 'Project name is required.' };
  }

  const modeCount =
    Number(hasPresetId || hasPresetIds) +
    Number(body?.xmlContent !== undefined && body?.xmlContent !== null);
  if (modeCount > 1) {
    setResponseStatus(event, 400);
    return { error: 'Specify only one setup input: presetId(s) or xmlContent.' };
  }

  if (hasPresetId && !presetId) {
    setResponseStatus(event, 400);
    return { error: 'Invalid preset ID.' };
  }

  if (hasPresetIds && presetIds.length === 0) {
    setResponseStatus(event, 400);
    return { error: 'Invalid preset IDs.' };
  }

  const selectedPresetIds = presetId ? [presetId] : presetIds;
  if (selectedPresetIds.length > 0) {
    const ownedPresets = db
      .select({ id: presetsTable.id })
      .from(presetsTable)
      .where(and(eq(presetsTable.user_id, user.id), inArray(presetsTable.id, selectedPresetIds)))
      .all();

    if (ownedPresets.length !== selectedPresetIds.length) {
      setResponseStatus(event, 404);
      return { error: 'One or more selected presets were not found.' };
    }
  }

  if (body?.xmlContent !== undefined && body?.xmlContent !== null && !hasXmlContent) {
    setResponseStatus(event, 400);
    return { error: 'Uploaded XML content cannot be empty.' };
  }

  let uploadedChannelList: ExtractedXmltvChannel[] | null = null;
  if (hasXmlContent) {
    try {
      uploadedChannelList = extractXmltvChannels(rawXmlContent);
    } catch (err) {
      setResponseStatus(event, 400);
      return {
        error: err instanceof Error ? err.message : 'Failed to parse uploaded XML content.',
      };
    }
  }

  const now = new Date().toISOString();

  const project = db.transaction((tx) => {
    const slug = generateUniqueProjectSlug(tx, name);
    const created = tx
      .insert(projectsTable)
      .values({
        user_id: user.id,
        name,
        slug,
        description: description || null,
        created_at: now,
        updated_at: now,
      })
      .returning()
      .get();

    const CHANNEL_CHUNK_SIZE = 100;

    if (uploadedChannelList) {
      for (let i = 0; i < uploadedChannelList.length; i += CHANNEL_CHUNK_SIZE) {
        const chunk = uploadedChannelList.slice(i, i + CHANNEL_CHUNK_SIZE);
        tx.insert(projectChannels)
          .values(
            chunk.map((ch, idx) => ({
              project_id: created.id,
              output_channel_id: ch.xml_id,
              output_display_name: ch.display_name || ch.xml_id,
              output_icon_url: ch.icon_url,
              is_selected: 1,
              sort_order: i + idx + 1,
            })),
          )
          .run();
      }

      return {
        ...created,
        total_channels: uploadedChannelList.length,
        selected_channels: uploadedChannelList.length,
      };
    }

    if (selectedPresetIds.length === 0) {
      return { ...created, total_channels: 0, selected_channels: 0 };
    }

    const sourcePresetChannels = tx
      .select()
      .from(presetChannels)
      .where(inArray(presetChannels.preset_id, selectedPresetIds))
      .orderBy(asc(presetChannels.sort_order), asc(presetChannels.id))
      .all();

    let nextOrder = 1;
    let selectedCount = 0;

    for (const pc of sourcePresetChannels) {
      if (pc.is_selected === 1) selectedCount++;
      const insertedChannel = tx
        .insert(projectChannels)
        .values({
          project_id: created.id,
          output_channel_id: pc.output_channel_id,
          output_display_name: pc.output_display_name,
          output_icon_url: pc.output_icon_url,
          is_selected: pc.is_selected,
          sort_order: nextOrder++,
        })
        .returning({ id: projectChannels.id })
        .get();

      tx.insert(projectChannelPresets)
        .values({
          project_channel_id: insertedChannel.id,
          preset_channel_id: pc.id,
          priority: 0,
        })
        .run();
    }

    return {
      ...created,
      total_channels: sourcePresetChannels.length,
      selected_channels: selectedCount,
    };
  });

  setResponseStatus(event, 201);
  return { project };
});
