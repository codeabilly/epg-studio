import { hydrateUserPresetChannels, parseUuid } from '../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const query = getQuery(event);
  const presetId = query.presetId ? parseUuid(query.presetId) : null;
  const search = typeof query.q === 'string' ? query.q.trim() : '';

  if (query.presetId && !presetId) {
    setResponseStatus(event, 400);
    return { error: 'Invalid preset ID.' };
  }

  const channels = hydrateUserPresetChannels(user.id, {
    presetId,
    query: search,
  });

  return { channels };
});
