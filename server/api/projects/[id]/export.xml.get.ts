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
    const filename = `${project.slug || slugifyFilename(project.name)}.xml`;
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
