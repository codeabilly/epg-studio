import zlib from 'zlib';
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
    const gzipped = zlib.gzipSync(xml);
    const filename = `${preset.slug || slugifyFilename(preset.name)}.xml.gz`;
    setHeader(event, 'Content-Type', 'application/gzip');
    setHeader(event, 'Content-Disposition', `attachment; filename="${filename}"`);
    return gzipped;
  } catch (err) {
    setResponseStatus(event, 404);
    return { error: err instanceof Error ? err.message : 'Export failed.' };
  }
});
