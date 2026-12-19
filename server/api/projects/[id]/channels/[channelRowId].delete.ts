import { and, eq } from 'drizzle-orm';
import { db } from '../../../../db';
import { projectChannels, projects as projectsTable } from '../../../../schema';
import { parseUuid, resolveProject } from '../../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const rawProjectParam = getRouterParam(event, 'id');
  const channelRowId = parseUuid(getRouterParam(event, 'channelRowId'));
  if (!rawProjectParam || !rawProjectParam.trim() || !channelRowId) {
    setResponseStatus(event, 400);
    return { error: 'Invalid project or channel ID.' };
  }

  const project = resolveProject(rawProjectParam, user.id);
  if (!project) {
    setResponseStatus(event, 404);
    return { error: 'Project not found.' };
  }
  const projectId = project.id;

  const deleted = db
    .delete(projectChannels)
    .where(and(eq(projectChannels.id, channelRowId), eq(projectChannels.project_id, projectId)))
    .returning({ id: projectChannels.id })
    .get();
  if (!deleted) {
    setResponseStatus(event, 404);
    return { error: 'Project channel entry not found.' };
  }

  db.update(projectsTable)
    .set({ updated_at: new Date().toISOString() })
    .where(eq(projectsTable.id, projectId))
    .run();

  return { deleted: true };
});
