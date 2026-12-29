import { and, eq } from 'drizzle-orm';
import { db } from '../../../db';
import { sources as sourcesTable } from '../../../schema';
import { parseUuid } from '../../../utils/epg';
import { refreshSingleSource } from '../../../utils/sourceRefresh';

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

  const outcome = await refreshSingleSource(existing);
  if (!outcome.ok) {
    setResponseStatus(event, 400);
    return { error: outcome.error ?? 'Refresh failed.' };
  }

  return {
    source: outcome.source,
    excludedProgrammesCount: outcome.excludedProgrammesCount ?? 0,
  };
});
