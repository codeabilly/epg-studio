import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db';
import { presets as presetsTable } from '../../schema';
import { parseUuid } from '../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const rawIds = Array.isArray(body?.ids) ? body.ids : [];
  const ids = Array.from(
    new Set(
      rawIds
        .map((v: unknown) => parseUuid(v))
        .filter((v: string | null): v is string => v !== null),
    ),
  );

  if (ids.length === 0) {
    setResponseStatus(event, 400);
    return { error: 'Provide at least one valid preset ID to delete.' };
  }

  const deletedRows = db
    .delete(presetsTable)
    .where(and(eq(presetsTable.user_id, user.id), inArray(presetsTable.id, ids)))
    .returning({ id: presetsTable.id })
    .all();

  return { deleted: deletedRows.length };
});
