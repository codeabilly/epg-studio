import { count, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db';
import { presetChannels, presets as presetsTable } from '../../schema';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);

  const presets = db
    .select({
      id: presetsTable.id,
      name: presetsTable.name,
      slug: presetsTable.slug,
      description: presetsTable.description,
      created_at: presetsTable.created_at,
      updated_at: presetsTable.updated_at,
      total_channels: count(presetChannels.id),
      selected_channels: sql<number>`COALESCE(SUM(CASE WHEN ${presetChannels.is_selected} = 1 THEN 1 ELSE 0 END), 0)`,
    })
    .from(presetsTable)
    .leftJoin(presetChannels, eq(presetChannels.preset_id, presetsTable.id))
    .where(eq(presetsTable.user_id, user.id))
    .groupBy(presetsTable.id)
    .orderBy(desc(presetsTable.updated_at), desc(presetsTable.id))
    .all();

  return { presets };
});
