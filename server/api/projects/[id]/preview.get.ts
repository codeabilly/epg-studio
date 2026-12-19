import zlib from 'zlib';
import {
  buildExportForProject,
  parseQueryChannelIds,
} from '../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const projectParam = getRouterParam(event, 'id')?.trim();
  if (!projectParam) {
    setResponseStatus(event, 400);
    return { error: 'Invalid project ID or slug.' };
  }

  try {
    const query = getQuery(event);
    const ids = parseQueryChannelIds(query.channelIds);
    const { xml, channelCount, programmeCount } = buildExportForProject(projectParam, ids, user.id);
    const xmlBytes = Buffer.byteLength(xml, 'utf8');
    const gzBytes = zlib.gzipSync(xml).byteLength;
    const lines = xml.split('\n');
    const previewLines = lines.slice(0, 120).join('\n');

    return {
      channelCount,
      programmeCount,
      xmlBytes,
      gzBytes,
      truncated: lines.length > 120,
      totalLines: lines.length,
      xmlPreview: previewLines,
    };
  } catch (err) {
    setResponseStatus(event, 404);
    return { error: err instanceof Error ? err.message : 'Preview failed.' };
  }
});
