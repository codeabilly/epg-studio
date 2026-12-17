import { eq } from 'drizzle-orm';
import { db, replaceSourceData } from '../../db';
import { fetchEpgXmlFromUrl } from '../../fetcher';
import { sources as sourcesTable } from '../../schema';
import { deriveSourceName } from '../../utils/epg';
import {
  filterProgrammesByExcludedText,
  parseProgrammeFilterInput,
  parseXmltvContent,
} from '../../xmltv';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
  const customName = typeof body?.name === 'string' ? body.name.trim() : '';

  if (!rawUrl) {
    setResponseStatus(event, 400);
    return { error: 'Please provide a source URL.' };
  }

  let filterConfig: ReturnType<typeof parseProgrammeFilterInput>;
  try {
    filterConfig = parseProgrammeFilterInput(body);
  } catch (err) {
    setResponseStatus(event, 400);
    return { error: err instanceof Error ? err.message : 'Invalid programme filter.' };
  }

  try {
    const xmlText = await fetchEpgXmlFromUrl(rawUrl);
    const { channels, programmes } = parseXmltvContent(xmlText);
    const { filtered, excludedCount } = filterProgrammesByExcludedText(
      programmes,
      filterConfig.programmeFilter,
      {
        matchMode: filterConfig.matchMode,
        caseSensitive: filterConfig.caseSensitive,
      },
    );
    const name = customName || deriveSourceName(rawUrl);
    const now = new Date().toISOString();

    const inserted = db
      .insert(sourcesTable)
      .values({
        user_id: user.id,
        name,
        url: rawUrl,
        programme_filter: filterConfig.programmeFilter,
        programme_filter_match_mode: filterConfig.matchMode,
        programme_filter_case_sensitive: filterConfig.caseSensitive,
        status: 'fetching',
        created_at: now,
      })
      .returning()
      .get();

    replaceSourceData(inserted.id, channels, filtered);

    const source = db
      .select()
      .from(sourcesTable)
      .where(eq(sourcesTable.id, inserted.id))
      .get();

    setResponseStatus(event, 201);
    return { source, excludedProgrammesCount: excludedCount };
  } catch (err) {
    setResponseStatus(event, 400);
    return {
      error: err instanceof Error ? err.message : 'Failed to parse EPG source.',
    };
  }
});
