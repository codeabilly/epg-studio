import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../../../db';
import { projectChannels, projects as projectsTable } from '../../../../schema';
import { parseUuid, resolveProject } from '../../../../utils/epg';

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
  const projectId = project.id;

  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const isSelected = body?.is_selected === true || body?.is_selected === 1 ? 1 : 0;
  const ids = Array.isArray(body?.ids)
    ? body.ids
        .map((v: unknown) => parseUuid(v))
        .filter((v: string | null): v is string => v !== null)
    : null;

  if (ids && ids.length > 0) {
    db.update(projectChannels)
      .set({ is_selected: isSelected })
      .where(and(eq(projectChannels.project_id, projectId), inArray(projectChannels.id, ids)))
      .run();
  } else {
    db.update(projectChannels)
      .set({ is_selected: isSelected })
      .where(eq(projectChannels.project_id, projectId))
      .run();
  }

  db.update(projectsTable)
    .set({ updated_at: new Date().toISOString() })
    .where(eq(projectsTable.id, projectId))
    .run();

  return { updated: true };
});
