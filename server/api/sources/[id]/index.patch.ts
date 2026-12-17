import { and, count, eq, or, sql } from 'drizzle-orm';
import { db } from '../../../db';
import {
  channels as channelsTable,
  programmes as programmesTable,
  sources as sourcesTable,
} from '../../../schema';
import { parseUuid } from '../../../utils/epg';

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const sourceId = parseUuid(getRouterParam(event, 'id'));
  if (!sourceId) {
    setResponseStatus(event, 400);
    return { error: 'Invalid source ID.' };
  }

  const existing = db
    .select()
    .from(sourcesTable)
    .where(and(eq(sourcesTable.id, sourceId), eq(sourcesTable.user_id, user.id)))
    .get();
  if (!existing) {
    setResponseStatus(event, 404);
    return { error: 'Source not found.' };
  }

  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  if (
    body?.programmeFilter !== undefined &&
    body?.programmeFilter !== null &&
    typeof body.programmeFilter !== 'string'
  ) {
    setResponseStatus(event, 400);
    return { error: 'Programme filter must be a string.' };
  }

  const rawFilter = typeof body?.programmeFilter === 'string' ? body.programmeFilter.trim() : '';
  if (rawFilter.length > 200) {
    setResponseStatus(event, 400);
    return { error: 'Programme filter string cannot exceed 200 characters.' };
  }

  const programmeFilter = rawFilter || null;
  const applyToExisting = body?.applyToExisting !== false;

  const { updatedSource, excludedProgrammesCount } = db.transaction((tx) => {
    let excludedCount = 0;

    if (programmeFilter && applyToExisting) {
      const escaped = escapeLikePattern(programmeFilter.toLowerCase());
      const pattern = `%${escaped}%`;

      const deleted = tx
        .delete(programmesTable)
        .where(
          and(
            eq(programmesTable.source_id, sourceId),
            or(
              sql`LOWER(${programmesTable.title}) LIKE ${pattern} ESCAPE '\\'`,
              sql`LOWER(COALESCE(${programmesTable.description}, '')) LIKE ${pattern} ESCAPE '\\'`,
            ),
          ),
        )
        .run();

      excludedCount = deleted.changes;

      if (excludedCount > 0) {
        const counts = tx
          .select({
            channel_xml_id: programmesTable.channel_xml_id,
            cnt: count(),
          })
          .from(programmesTable)
          .where(eq(programmesTable.source_id, sourceId))
          .groupBy(programmesTable.channel_xml_id)
          .all();

        const countMap = new Map(counts.map((r) => [r.channel_xml_id, r.cnt]));
        const sourceChannels = tx
          .select({
            id: channelsTable.id,
            xml_id: channelsTable.xml_id,
            programme_count: channelsTable.programme_count,
          })
          .from(channelsTable)
          .where(eq(channelsTable.source_id, sourceId))
          .all();

        for (const ch of sourceChannels) {
          const nextCount = countMap.get(ch.xml_id) ?? 0;
          if (ch.programme_count !== nextCount) {
            tx.update(channelsTable)
              .set({ programme_count: nextCount })
              .where(eq(channelsTable.id, ch.id))
              .run();
          }
        }

        const totalProgrammes = counts.reduce((acc, r) => acc + r.cnt, 0);
        const updated = tx
          .update(sourcesTable)
          .set({
            programme_filter: programmeFilter,
            programme_count: totalProgrammes,
          })
          .where(and(eq(sourcesTable.id, sourceId), eq(sourcesTable.user_id, user.id)))
          .returning()
          .get();

        return { updatedSource: updated, excludedProgrammesCount: excludedCount };
      }
    }

    const updated = tx
      .update(sourcesTable)
      .set({ programme_filter: programmeFilter })
      .where(and(eq(sourcesTable.id, sourceId), eq(sourcesTable.user_id, user.id)))
      .returning()
      .get();

    return { updatedSource: updated, excludedProgrammesCount: excludedCount };
  });

  return { source: updatedSource, excludedProgrammesCount };
});
