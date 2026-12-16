import { and, asc, eq, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../db';
import { channels as channelsTable, sources as sourcesTable } from '../../schema';
import { parseUuid } from '../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const query = getQuery(event);
  const sourceId = query.sourceId ? parseUuid(query.sourceId) : null;
  const search = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';

  const conditions: SQL[] = [eq(sourcesTable.user_id, user.id)];
  if (sourceId) {
    conditions.push(eq(channelsTable.source_id, sourceId));
  }
  if (search) {
    const pattern = `%${search}%`;
    const searchCond = or(
      sql`LOWER(${channelsTable.display_name}) LIKE ${pattern}`,
      sql`LOWER(${channelsTable.xml_id}) LIKE ${pattern}`,
    );
    if (searchCond) conditions.push(searchCond);
  }

  const channels = db
    .select({
      id: channelsTable.id,
      source_id: channelsTable.source_id,
      xml_id: channelsTable.xml_id,
      display_name: channelsTable.display_name,
      icon_url: channelsTable.icon_url,
      channel_url: channelsTable.channel_url,
      programme_count: channelsTable.programme_count,
      source_name: sourcesTable.name,
    })
    .from(channelsTable)
    .innerJoin(sourcesTable, eq(sourcesTable.id, channelsTable.source_id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(sql`${channelsTable.display_name} COLLATE NOCASE ASC`, asc(sourcesTable.name))
    .all();

  return { channels };
});
