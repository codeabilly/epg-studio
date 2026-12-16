import { and, eq } from 'drizzle-orm';
import { db } from '../../../db';
import { presets as presetsTable } from '../../../schema';
import { generateUniquePresetSlug, resolvePreset } from '../../../utils/epg';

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

  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const name =
    typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : existing.name;
  const description =
    body?.description !== undefined
      ? typeof body.description === 'string'
        ? body.description.trim() || null
        : null
      : existing.description;

  const slug =
    name !== existing.name
      ? generateUniquePresetSlug(db, name, existing.id)
      : existing.slug;

  const now = new Date().toISOString();
  const updated = db
    .update(presetsTable)
    .set({ name, slug, description, updated_at: now })
    .where(and(eq(presetsTable.id, existing.id), eq(presetsTable.user_id, user.id)))
    .returning()
    .get();

  return { preset: updated };
});
