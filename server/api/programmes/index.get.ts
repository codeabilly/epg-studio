import { and, eq, gt, isNotNull, sql } from 'drizzle-orm';
import { db } from '../../db';
import { programmes as programmesTable, sources as sourcesTable } from '../../schema';
import { parsePositiveInt, parseUuid } from '../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const query = getQuery(event);
  const sourceId = parseUuid(query.sourceId);
  const channelXmlId =
    typeof query.channelXmlId === 'string' ? query.channelXmlId.trim() : '';
  const limitRaw = parsePositiveInt(query.limit) ?? 150;
  const limit = Math.min(limitRaw, 500);
  const onlyFuture = query.onlyFuture === '1' || query.onlyFuture === 'true';

  if (!sourceId || !channelXmlId) {
    setResponseStatus(event, 400);
    return { error: 'sourceId and channelXmlId are required.' };
  }

  const ownedSource = db
    .select({ id: sourcesTable.id })
    .from(sourcesTable)
    .where(and(eq(sourcesTable.id, sourceId), eq(sourcesTable.user_id, user.id)))
    .get();
  if (!ownedSource) {
    setResponseStatus(event, 404);
    return { error: 'Source not found.' };
  }

  const conditions = [
    eq(programmesTable.source_id, sourceId),
    eq(programmesTable.channel_xml_id, channelXmlId),
  ];

  if (onlyFuture) {
    const nowIso = new Date().toISOString();
    conditions.push(isNotNull(programmesTable.stop_iso), gt(programmesTable.stop_iso, nowIso));
  }

  const programmes = db
    .select()
    .from(programmesTable)
    .where(and(...conditions))
    .orderBy(sql`COALESCE(${programmesTable.start_iso}, ${programmesTable.start_time}) ASC`)
    .limit(limit)
    .all();

  return { programmes };
});
