import { hydrateProjectChannels, resolveProject } from '../../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const rawParam = getRouterParam(event, 'id');
  if (!rawParam || !rawParam.trim()) {
    setResponseStatus(event, 400);
    return { error: 'Invalid project ID or slug.' };
  }

  const project = resolveProject(rawParam, user.id);
  if (!project) {
    setResponseStatus(event, 404);
    return { error: 'Project not found.' };
  }

  const channels = hydrateProjectChannels(project.id, user.id);
  return { project, channels };
});
