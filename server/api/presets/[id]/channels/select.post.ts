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
  const isSelected = body?.is_selected === true || body?.is_selected === 1 ? 1 : 0;
  const ids = Array.isArray(body?.ids)
    ? body.ids
        .map((v: unknown) => parseUuid(v))
        .filter((v: string | null): v is string => v !== null)
    : null;

  if (ids && ids.length > 0) {
    db.update(presetChannels)
      .set({ is_selected: isSelected })
      .where(and(eq(presetChannels.preset_id, presetId), inArray(presetChannels.id, ids)))
      .run();
  } else {
    db.update(presetChannels)
      .set({ is_selected: isSelected })
      .where(eq(presetChannels.preset_id, presetId))
      .run();
  }

  db.update(presetsTable)
    .set({ updated_at: new Date().toISOString() })
    .where(eq(presetsTable.id, presetId))
    .run();

  return { updated: true };
});
