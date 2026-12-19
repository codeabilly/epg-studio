import { count, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db';
import { projectChannels, projects as projectsTable } from '../../schema';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);

  const projects = db
    .select({
      id: projectsTable.id,
      name: projectsTable.name,
      slug: projectsTable.slug,
      description: projectsTable.description,
      created_at: projectsTable.created_at,
      updated_at: projectsTable.updated_at,
      total_channels: count(projectChannels.id),
      selected_channels: sql<number>`COALESCE(SUM(CASE WHEN ${projectChannels.is_selected} = 1 THEN 1 ELSE 0 END), 0)`,
    })
    .from(projectsTable)
    .leftJoin(projectChannels, eq(projectChannels.project_id, projectsTable.id))
    .where(eq(projectsTable.user_id, user.id))
    .groupBy(projectsTable.id)
    .orderBy(desc(projectsTable.updated_at), desc(projectsTable.id))
    .all();

  return { projects };
});
