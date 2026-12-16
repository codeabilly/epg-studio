import { and, eq } from 'drizzle-orm';
import { db, replaceSourceData } from '../../../db';
import { fetchEpgXmlFromUrl } from '../../../fetcher';
import { buildSampleFeedA, buildSampleFeedB } from '../../../sampleData';
import { sources as sourcesTable } from '../../../schema';
import { parseUuid } from '../../../utils/epg';
import { parseXmltvContent } from '../../../xmltv';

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

  if (existing.url.startsWith('manual://')) {
    setResponseStatus(event, 400);
    return { error: 'Uploaded XML sources have no remote URL to refresh.' };
  }

  db.update(sourcesTable)
    .set({ status: 'fetching', error_message: null })
    .where(and(eq(sourcesTable.id, sourceId), eq(sourcesTable.user_id, user.id)))
    .run();

  try {
    let xmlText: string;
    if (existing.url === 'https://feeds.example.org/eurobroadcast-core.xml') {
      xmlText = buildSampleFeedA();
    } else if (existing.url === 'https://feeds.example.org/cinema-sports.xml.gz') {
      xmlText = buildSampleFeedB();
    } else {
      xmlText = await fetchEpgXmlFromUrl(existing.url);
    }

    const { channels, programmes } = parseXmltvContent(xmlText);
    replaceSourceData(sourceId, channels, programmes);

    const updated = db
      .select()
      .from(sourcesTable)
      .where(and(eq(sourcesTable.id, sourceId), eq(sourcesTable.user_id, user.id)))
      .get();
    return { source: updated };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Refresh failed.';
    db.update(sourcesTable)
      .set({ status: 'error', error_message: message })
      .where(and(eq(sourcesTable.id, sourceId), eq(sourcesTable.user_id, user.id)))
      .run();
    setResponseStatus(event, 400);
    return { error: message };
  }
});
