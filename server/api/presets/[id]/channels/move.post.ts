import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../../../db';
import { presetChannels, presets as presetsTable } from '../../../../schema';
import { parseUuid, resolvePreset } from '../../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const rawParam = getRouterParam(event, 'id');
  if (!rawParam || !rawParam.trim()) {
    setResponseStatus(event, 400);
    return { error: 'Invalid source preset ID or slug.' };
  }

  const sourcePreset = resolvePreset(rawParam, user.id);
  if (!sourcePreset) {
    setResponseStatus(event, 404);
    return { error: 'Source preset not found.' };
  }

  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const rawTarget = typeof body?.targetPresetId === 'string' ? body.targetPresetId.trim() : '';
  if (!rawTarget) {
    setResponseStatus(event, 400);
    return { error: 'Select a destination preset.' };
  }

  const targetPreset = resolvePreset(rawTarget, user.id);
  if (!targetPreset) {
    setResponseStatus(event, 404);
    return { error: 'Destination preset not found.' };
  }

  if (sourcePreset.id === targetPreset.id) {
    setResponseStatus(event, 400);
    return { error: 'Destination preset must be different from the current preset.' };
  }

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
    return { error: 'Provide at least one valid channel ID to move.' };
  }

  const movedCount = db.transaction((tx) => {
    const rowsToMove = tx
      .select({ id: presetChannels.id })
      .from(presetChannels)
      .where(and(eq(presetChannels.preset_id, sourcePreset.id), inArray(presetChannels.id, ids)))
      .orderBy(asc(presetChannels.sort_order), asc(presetChannels.id))
      .all();

    if (rowsToMove.length === 0) {
      return 0;
    }

    const maxOrderRow = tx
      .select({
        maxOrder: sql<number>`COALESCE(MAX(${presetChannels.sort_order}), 0)`,
      })
      .from(presetChannels)
      .where(eq(presetChannels.preset_id, targetPreset.id))
      .get();

    let nextOrder = (maxOrderRow?.maxOrder ?? 0) + 1;

    for (const row of rowsToMove) {
      tx.update(presetChannels)
        .set({
          preset_id: targetPreset.id,
          sort_order: nextOrder++,
        })
        .where(and(eq(presetChannels.id, row.id), eq(presetChannels.preset_id, sourcePreset.id)))
        .run();
    }

    const now = new Date().toISOString();
    tx.update(presetsTable)
      .set({ updated_at: now })
      .where(and(eq(presetsTable.id, sourcePreset.id), eq(presetsTable.user_id, user.id)))
      .run();
    tx.update(presetsTable)
      .set({ updated_at: now })
      .where(and(eq(presetsTable.id, targetPreset.id), eq(presetsTable.user_id, user.id)))
      .run();

    return rowsToMove.length;
  });

  return {
    moved: movedCount,
    targetPreset: {
      id: targetPreset.id,
      slug: targetPreset.slug,
      name: targetPreset.name,
    },
  };
});
