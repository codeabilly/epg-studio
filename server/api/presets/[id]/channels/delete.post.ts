import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../../../db';
import { presetChannels, presets as presetsTable } from '../../../../schema';
import { parseUuid, resolvePreset } from '../../../../utils/epg';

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
  const rawIds = Array.isArray(body?.ids) ? body.ids : [];
  const ids = Array.from(
    new Set(
      rawIds
        .map((v: unknown) => parseUuid(v))
        .filter((v: string | null): v is string => v !== null),
    ),
  );

  if (ids.length === 0) {
    setResponseStatus(event, 400);
    return { error: 'Provide at least one valid channel ID to delete.' };
  }

  const deletedRows = db
    .delete(presetChannels)
    .where(and(eq(presetChannels.preset_id, presetId), inArray(presetChannels.id, ids)))
    .returning({ id: presetChannels.id })
    .all();

  if (deletedRows.length > 0) {
    db.update(presetsTable)
      .set({ updated_at: new Date().toISOString() })
      .where(eq(presetsTable.id, presetId))
      .run();
  }

  return { deleted: deletedRows.length };
});
