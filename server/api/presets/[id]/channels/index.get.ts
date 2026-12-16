import { hydratePresetChannels, resolvePreset } from '../../../../utils/epg';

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

  const channels = hydratePresetChannels(preset.id, user.id);
  return { preset, channels };
});
