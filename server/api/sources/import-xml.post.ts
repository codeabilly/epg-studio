import { eq } from 'drizzle-orm';
import { db, replaceSourceData } from '../../db';
import { sources as sourcesTable } from '../../schema';
import {
  filterProgrammesByExcludedText,
  parseProgrammeFilterInput,
  parseXmltvContent,
} from '../../xmltv';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const xmlContent = typeof body?.xmlContent === 'string' ? body.xmlContent : '';

  if (!xmlContent.trim()) {
    setResponseStatus(event, 400);
    return { error: 'XML content cannot be empty.' };
  }

  let filterConfig: ReturnType<typeof parseProgrammeFilterInput>;
  try {
    filterConfig = parseProgrammeFilterInput(body);
  } catch (err) {
    setResponseStatus(event, 400);
    return { error: err instanceof Error ? err.message : 'Invalid programme filter.' };
  }

  try {
    const { channels, programmes } = parseXmltvContent(xmlContent);
    const { filtered, excludedCount } = filterProgrammesByExcludedText(
      programmes,
      filterConfig.programmeFilter,
      {
        matchMode: filterConfig.matchMode,
        caseSensitive: filterConfig.caseSensitive,
      },
    );
    const now = new Date().toISOString();
    const label = name || `Uploaded XML (${now.slice(0, 10)})`;

    const inserted = db
      .insert(sourcesTable)
      .values({
        user_id: user.id,
        name: label,
        url: 'manual://xml-import',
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
      error: err instanceof Error ? err.message : 'Failed to parse XMLTV content.',
    };
  }
});
