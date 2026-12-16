import { and, eq } from 'drizzle-orm';
import { db } from '../../../db';
import { presets as presetsTable } from '../../../schema';
import { resolvePreset } from '../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const rawParam = getRouterParam(event, 'id');
  if (!rawParam || !rawParam.trim()) {
    setResponseStatus(event, 400);
    return { error: 'Invalid preset ID or slug.' };
  }

  const existing = resolvePreset(rawParam, user.id);
  if (!existing) {
    setResponseStatus(event, 404);
    return { error: 'Preset not found.' };
  }

  db.delete(presetsTable)
    .where(and(eq(presetsTable.id, existing.id), eq(presetsTable.user_id, user.id)))
    .run();

  return { deleted: true };
});
