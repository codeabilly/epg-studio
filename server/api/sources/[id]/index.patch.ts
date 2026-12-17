import { and, count, eq, inArray } from 'drizzle-orm';
import { db } from '../../../db';
import {
  channels as channelsTable,
  programmes as programmesTable,
  sources as sourcesTable,
} from '../../../schema';
import { parseUuid } from '../../../utils/epg';
import {
  doesProgrammeMatchFilter,
  parseProgrammeFilterInput,
} from '../../../xmltv';

const CHUNK_SIZE = 200;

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

  let filterConfig: ReturnType<typeof parseProgrammeFilterInput>;
  try {
    filterConfig = parseProgrammeFilterInput(body);
  } catch (err) {
    setResponseStatus(event, 400);
    return { error: err instanceof Error ? err.message : 'Invalid programme filter.' };
  }

  const applyToExisting = body?.applyToExisting !== false;

  const { updatedSource, excludedProgrammesCount } = db.transaction((tx) => {
    let excludedCount = 0;

    if (filterConfig.programmeFilter && applyToExisting) {
      const storedProgrammes = tx
        .select({
          id: programmesTable.id,
          title: programmesTable.title,
          description: programmesTable.description,
        })
        .from(programmesTable)
        .where(eq(programmesTable.source_id, sourceId))
        .all();

      const idsToDelete: string[] = [];
      for (const prog of storedProgrammes) {
        if (
          doesProgrammeMatchFilter(
            prog,
            filterConfig.programmeFilter,
            filterConfig.matchMode,
            filterConfig.caseSensitive,
          )
        ) {
          idsToDelete.push(prog.id);
        }
      }

      for (let i = 0; i < idsToDelete.length; i += CHUNK_SIZE) {
        const chunk = idsToDelete.slice(i, i + CHUNK_SIZE);
        const del = tx
          .delete(programmesTable)
          .where(and(eq(programmesTable.source_id, sourceId), inArray(programmesTable.id, chunk)))
          .run();
        excludedCount += del.changes;
      }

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
            programme_filter: filterConfig.programmeFilter,
            programme_filter_match_mode: filterConfig.matchMode,
            programme_filter_case_sensitive: filterConfig.caseSensitive,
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
      .set({
        programme_filter: filterConfig.programmeFilter,
        programme_filter_match_mode: filterConfig.matchMode,
        programme_filter_case_sensitive: filterConfig.caseSensitive,
      })
      .where(and(eq(sourcesTable.id, sourceId), eq(sourcesTable.user_id, user.id)))
      .returning()
      .get();

    return { updatedSource: updated, excludedProgrammesCount: excludedCount };
  });

  return { source: updatedSource, excludedProgrammesCount };
});
