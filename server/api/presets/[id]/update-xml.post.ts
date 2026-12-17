import { and, asc, eq, inArray, max } from 'drizzle-orm';
import { db } from '../../../db';
import { presetChannels, presets as presetsTable } from '../../../schema';
import { resolvePreset } from '../../../utils/epg';
import { extractXmltvChannels } from '../../../xmltv';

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
  const rawXmlContent = typeof body?.xmlContent === 'string' ? body.xmlContent : '';
  if (!rawXmlContent.trim()) {
    setResponseStatus(event, 400);
    return { error: 'Uploaded XML content cannot be empty.' };
  }

  const dryRun = body?.dryRun === true;
  const removeMissing = body?.removeMissing === true;

  let xmlChannels;
  try {
    xmlChannels = extractXmltvChannels(rawXmlContent);
  } catch (err) {
    setResponseStatus(event, 400);
    return {
      error: err instanceof Error ? err.message : 'Failed to parse uploaded XML file.',
    };
  }

  const existingRows = db
    .select({
      id: presetChannels.id,
      output_channel_id: presetChannels.output_channel_id,
      output_display_name: presetChannels.output_display_name,
    })
    .from(presetChannels)
    .where(eq(presetChannels.preset_id, presetId))
    .orderBy(asc(presetChannels.sort_order), asc(presetChannels.id))
    .all();

  const existingById = new Map<string, (typeof existingRows)[number]>();
  for (const row of existingRows) {
    const key = row.output_channel_id.trim();
    if (key && !existingById.has(key)) {
      existingById.set(key, row);
    }
  }

  const xmlIdsSet = new Set<string>(xmlChannels.map((ch) => ch.xml_id));

  const newChannels = xmlChannels.filter((ch) => !existingById.has(ch.xml_id));
  const missingChannels = existingRows
    .filter((row) => !xmlIdsSet.has(row.output_channel_id.trim()))
    .map((row) => ({
      id: row.id,
      output_channel_id: row.output_channel_id,
      output_display_name: row.output_display_name,
    }));

  const matchedCount = existingRows.length - missingChannels.length;

  if (dryRun) {
    return {
      dryRun: true,
      matchedCount,
      addedCount: newChannels.length,
      removedCount: removeMissing ? missingChannels.length : 0,
      added: newChannels.map((ch) => ({
        output_channel_id: ch.xml_id,
        output_display_name: ch.display_name,
      })),
      missing: missingChannels,
    };
  }

  db.transaction((tx) => {
    const maxOrderRow = tx
      .select({ max_order: max(presetChannels.sort_order) })
      .from(presetChannels)
      .where(eq(presetChannels.preset_id, presetId))
      .get();
    let nextSortOrder = (maxOrderRow?.max_order ?? 0) + 1;

    const CHANNEL_CHUNK_SIZE = 100;
    for (let i = 0; i < newChannels.length; i += CHANNEL_CHUNK_SIZE) {
      const chunk = newChannels.slice(i, i + CHANNEL_CHUNK_SIZE);
      tx.insert(presetChannels)
        .values(
          chunk.map((ch) => ({
            preset_id: presetId,
            output_channel_id: ch.xml_id,
            output_display_name: ch.display_name || ch.xml_id,
            output_icon_url: ch.icon_url,
            is_selected: 1,
            sort_order: nextSortOrder++,
          })),
        )
        .run();
    }

    if (removeMissing && missingChannels.length > 0) {
      const idsToDelete = missingChannels.map((m) => m.id);
      for (let i = 0; i < idsToDelete.length; i += CHANNEL_CHUNK_SIZE) {
        const chunkIds = idsToDelete.slice(i, i + CHANNEL_CHUNK_SIZE);
        tx.delete(presetChannels)
          .where(and(eq(presetChannels.preset_id, presetId), inArray(presetChannels.id, chunkIds)))
          .run();
      }
    }

    if (newChannels.length > 0 || (removeMissing && missingChannels.length > 0)) {
      tx.update(presetsTable)
        .set({ updated_at: new Date().toISOString() })
        .where(eq(presetsTable.id, presetId))
        .run();
    }
  });

  return {
    dryRun: false,
    matchedCount,
    addedCount: newChannels.length,
    removedCount: removeMissing ? missingChannels.length : 0,
    added: newChannels.map((ch) => ({
      output_channel_id: ch.xml_id,
      output_display_name: ch.display_name,
    })),
    missing: missingChannels,
  };
});
