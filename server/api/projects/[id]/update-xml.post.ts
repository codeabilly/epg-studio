import { and, asc, eq, inArray, max } from 'drizzle-orm';
import { db } from '../../../db';
import { projectChannels, projects as projectsTable } from '../../../schema';
import { resolveProject } from '../../../utils/epg';
import { extractXmltvChannels } from '../../../xmltv';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const rawParam = getRouterParam(event, 'id');
  if (!rawParam || !rawParam.trim()) {
    setResponseStatus(event, 400);
    return { error: 'Invalid project ID or slug.' };
  }

  const project = resolveProject(rawParam, user.id);
  if (!project) {
    setResponseStatus(event, 404);
    return { error: 'Project not found.' };
  }
  const projectId = project.id;

  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const rawXmlContent = typeof body?.xmlContent === 'string' ? body.xmlContent : '';
  if (!rawXmlContent.trim()) {
    setResponseStatus(event, 400);
    return { error: 'Uploaded XML content cannot be empty.' };
  }

  const dryRun = body?.dryRun === true;
  const removeMissing = body?.removeMissing === true;

  let xmlChannels;
  try {
    xmlChannels = extractXmltvChannels(rawXmlContent);
  } catch (err) {
    setResponseStatus(event, 400);
    return {
      error: err instanceof Error ? err.message : 'Failed to parse uploaded XML file.',
    };
  }

  const existingRows = db
    .select({
      id: projectChannels.id,
      output_channel_id: projectChannels.output_channel_id,
      output_display_name: projectChannels.output_display_name,
    })
    .from(projectChannels)
    .where(eq(projectChannels.project_id, projectId))
    .orderBy(asc(projectChannels.sort_order), asc(projectChannels.id))
    .all();

  const existingById = new Map<string, (typeof existingRows)[number]>();
  for (const row of existingRows) {
    const key = row.output_channel_id.trim();
    if (key && !existingById.has(key)) {
      existingById.set(key, row);
    }
  }

  const xmlIdsSet = new Set<string>(xmlChannels.map((ch) => ch.xml_id));

  const newChannels = xmlChannels.filter((ch) => !existingById.has(ch.xml_id));
  const missingChannels = existingRows
    .filter((row) => !xmlIdsSet.has(row.output_channel_id.trim()))
    .map((row) => ({
      id: row.id,
      output_channel_id: row.output_channel_id,
      output_display_name: row.output_display_name,
    }));

  const matchedCount = existingRows.length - missingChannels.length;

  if (dryRun) {
    return {
      dryRun: true,
      matchedCount,
      addedCount: newChannels.length,
      removedCount: removeMissing ? missingChannels.length : 0,
      added: newChannels.map((ch) => ({
        output_channel_id: ch.xml_id,
        output_display_name: ch.display_name,
      })),
      missing: missingChannels,
    };
  }

  db.transaction((tx) => {
    const maxOrderRow = tx
      .select({ max_order: max(projectChannels.sort_order) })
      .from(projectChannels)
      .where(eq(projectChannels.project_id, projectId))
      .get();
    let nextSortOrder = (maxOrderRow?.max_order ?? 0) + 1;

    const CHANNEL_CHUNK_SIZE = 100;
    for (let i = 0; i < newChannels.length; i += CHANNEL_CHUNK_SIZE) {
      const chunk = newChannels.slice(i, i + CHANNEL_CHUNK_SIZE);
      tx.insert(projectChannels)
        .values(
          chunk.map((ch) => ({
            project_id: projectId,
            output_channel_id: ch.xml_id,
            output_display_name: ch.display_name || ch.xml_id,
            output_icon_url: ch.icon_url,
            is_selected: 1,
            sort_order: nextSortOrder++,
          })),
        )
        .run();
    }

    if (removeMissing && missingChannels.length > 0) {
      const idsToDelete = missingChannels.map((m) => m.id);
      for (let i = 0; i < idsToDelete.length; i += CHANNEL_CHUNK_SIZE) {
        const chunkIds = idsToDelete.slice(i, i + CHANNEL_CHUNK_SIZE);
        tx.delete(projectChannels)
          .where(and(eq(projectChannels.project_id, projectId), inArray(projectChannels.id, chunkIds)))
          .run();
      }
    }

    if (newChannels.length > 0 || (removeMissing && missingChannels.length > 0)) {
      tx.update(projectsTable)
        .set({ updated_at: new Date().toISOString() })
        .where(eq(projectsTable.id, projectId))
        .run();
    }
  });

  return {
    dryRun: false,
    matchedCount,
    addedCount: newChannels.length,
    removedCount: removeMissing ? missingChannels.length : 0,
    added: newChannels.map((ch) => ({
      output_channel_id: ch.xml_id,
      output_display_name: ch.display_name,
    })),
    missing: missingChannels,
  };
});
