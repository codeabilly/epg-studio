import {
  buildExportForPreset,
  parseQueryChannelIds,
  slugifyFilename,
} from '../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const presetParam = getRouterParam(event, 'id')?.trim();
  if (!presetParam) {
    setResponseStatus(event, 400);
    return { error: 'Invalid preset ID or slug.' };
  }

  try {
    const query = getQuery(event);
    const ids = parseQueryChannelIds(query.channelIds);
    const { preset, xml } = buildExportForPreset(presetParam, ids, user.id);
    const filename = `${preset.slug || slugifyFilename(preset.name)}.xml`;
    setHeader(event, 'Content-Type', 'application/xml; charset=utf-8');
    if (query.inline !== '1') {
      setHeader(event, 'Content-Disposition', `attachment; filename="${filename}"`);
    }
    return xml;
  } catch (err) {
    setResponseStatus(event, 404);
    return { error: err instanceof Error ? err.message : 'Export failed.' };
  }
});
