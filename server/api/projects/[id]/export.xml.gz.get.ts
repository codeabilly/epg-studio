import zlib from 'zlib';
import {
  buildExportForProject,
  parseQueryChannelIds,
  slugifyFilename,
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
    const { project, xml } = buildExportForProject(projectParam, ids, user.id);
    const gzipped = zlib.gzipSync(xml);
    const filename = `${project.slug || slugifyFilename(project.name)}.xml.gz`;
    setHeader(event, 'Content-Type', 'application/gzip');
    setHeader(event, 'Content-Disposition', `attachment; filename="${filename}"`);
    return gzipped;
  } catch (err) {
    setResponseStatus(event, 404);
    return { error: err instanceof Error ? err.message : 'Export failed.' };
  }
});
