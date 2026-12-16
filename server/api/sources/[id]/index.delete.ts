import { and, eq } from 'drizzle-orm';
import { db } from '../../../db';
import { sources as sourcesTable } from '../../../schema';
import { parseUuid } from '../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const sourceId = parseUuid(getRouterParam(event, 'id'));
  if (!sourceId) {
    setResponseStatus(event, 400);
    return { error: 'Invalid source ID.' };
  }

  const deleted = db
    .delete(sourcesTable)
    .where(and(eq(sourcesTable.id, sourceId), eq(sourcesTable.user_id, user.id)))
    .returning({ id: sourcesTable.id })
    .get();
  if (!deleted) {
    setResponseStatus(event, 404);
    return { error: 'Source not found.' };
  }

  return { deleted: true };
});
