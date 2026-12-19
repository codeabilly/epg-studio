import { and, eq } from 'drizzle-orm';
import { db } from '../../../db';
import { projects as projectsTable } from '../../../schema';
import { resolveProject } from '../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const rawParam = getRouterParam(event, 'id');
  if (!rawParam || !rawParam.trim()) {
    setResponseStatus(event, 400);
    return { error: 'Invalid project ID or slug.' };
  }

  const existing = resolveProject(rawParam, user.id);
  if (!existing) {
    setResponseStatus(event, 404);
    return { error: 'Project not found.' };
  }

  db.delete(projectsTable)
    .where(and(eq(projectsTable.id, existing.id), eq(projectsTable.user_id, user.id)))
    .run();

  return { deleted: true };
});
