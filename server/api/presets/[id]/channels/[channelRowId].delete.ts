import { and, eq } from 'drizzle-orm';
import { db } from '../../../../db';
import { presetChannels, presets as presetsTable } from '../../../../schema';
import { parseUuid, resolvePreset } from '../../../../utils/epg';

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

  const deleted = db
    .delete(presetChannels)
    .where(and(eq(presetChannels.id, channelRowId), eq(presetChannels.preset_id, presetId)))
    .returning({ id: presetChannels.id })
    .get();
  if (!deleted) {
    setResponseStatus(event, 404);
    return { error: 'Preset channel entry not found.' };
  }

  db.update(presetsTable)
    .set({ updated_at: new Date().toISOString() })
    .where(eq(presetsTable.id, presetId))
    .run();

  return { deleted: true };
});
