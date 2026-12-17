import { and, asc, eq, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../db';
import { channels as channelsTable, sources as sourcesTable } from '../../schema';
import { lookupNowPlayingBySourceChannels, parseUuid } from '../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const query = getQuery(event);
  const sourceId = query.sourceId ? parseUuid(query.sourceId) : null;
  const search = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';
  const includeNowPlaying =
    query.includeNowPlaying === '1' || query.includeNowPlaying === 'true';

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

  if (!includeNowPlaying || channels.length === 0) {
    return { channels };
  }

  const channelsBySource = new Map<string, Set<string>>();
  for (const ch of channels) {
    if (ch.programme_count <= 0) continue;
    const set = channelsBySource.get(ch.source_id) ?? new Set<string>();
    set.add(ch.xml_id);
    channelsBySource.set(ch.source_id, set);
  }

  const nowPlayingByKey = lookupNowPlayingBySourceChannels(channelsBySource);

  return {
    channels: channels.map((ch) => ({
      ...ch,
      now_playing: nowPlayingByKey.get(`${ch.source_id}\0${ch.xml_id}`) ?? null,
    })),
  };
});
