import zlib from 'zlib';
import {
  buildExportForProject,
  parseEpgFeedFilename,
  parseQueryChannelIds,
  slugifyFilename,
} from '../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const parsed = parseEpgFeedFilename(getRouterParam(event, 'file'));
  if (!parsed) {
    setResponseStatus(event, 404);
    return { error: 'EPG route must end with .xml or .xml.gz.' };
  }

  try {
    const query = getQuery(event);
    const ids = parseQueryChannelIds(query.channelIds);
    const { project, xml } = buildExportForProject(parsed.slug, ids, user.id);
    const baseFilename = project.slug || slugifyFilename(project.name);

    setHeader(event, 'X-Content-Type-Options', 'nosniff');

    if (parsed.format === 'gz') {
      const gzipped = zlib.gzipSync(xml);
      setHeader(event, 'Content-Type', 'application/gzip');
      setHeader(event, 'Content-Disposition', `attachment; filename="${baseFilename}.xml.gz"`);
      return gzipped;
    }

    setHeader(event, 'Content-Type', 'application/xml; charset=utf-8');
    return xml;
  } catch (err) {
    setResponseStatus(event, 404);
    return { error: err instanceof Error ? err.message : 'Export failed.' };
  }
});
