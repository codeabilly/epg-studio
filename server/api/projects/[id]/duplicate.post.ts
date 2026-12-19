import { asc, eq } from 'drizzle-orm';
import { db } from '../../../db';
import {
  projectChannelPresets,
  projectChannels,
  projects as projectsTable,
} from '../../../schema';
import { generateUniqueProjectSlug, resolveProject } from '../../../utils/epg';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const rawParam = getRouterParam(event, 'id');
  if (!rawParam || !rawParam.trim()) {
    setResponseStatus(event, 400);
    return { error: 'Invalid project ID or slug.' };
  }

  const existing = resolveProject(rawParam, user.id);
  if (!existing) {
    setResponseStatus(event, 404);
    return { error: 'Project not found.' };
  }
  const projectId = existing.id;

  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const requestedName = typeof body?.name === 'string' ? body.name.trim() : '';
  const newName = requestedName || `${existing.name} (Copy)`;
  const now = new Date().toISOString();

  try {
    const project = db.transaction((tx) => {
      const slug = generateUniqueProjectSlug(tx, newName);
      const created = tx
        .insert(projectsTable)
        .values({
          user_id: user.id,
          name: newName,
          slug,
          description: existing.description,
          created_at: now,
          updated_at: now,
        })
        .returning()
        .get();

      const channelsToCopy = tx
        .select()
        .from(projectChannels)
        .where(eq(projectChannels.project_id, projectId))
        .orderBy(asc(projectChannels.sort_order), asc(projectChannels.id))
        .all();

      let selectedCount = 0;
      for (const ch of channelsToCopy) {
        if (ch.is_selected === 1) selectedCount++;
        const insertedChannel = tx
          .insert(projectChannels)
          .values({
            project_id: created.id,
            output_channel_id: ch.output_channel_id,
            output_display_name: ch.output_display_name,
            output_icon_url: ch.output_icon_url,
            is_selected: ch.is_selected,
            sort_order: ch.sort_order,
          })
          .returning()
          .get();

        const chPresets = tx
          .select({
            preset_channel_id: projectChannelPresets.preset_channel_id,
            priority: projectChannelPresets.priority,
          })
          .from(projectChannelPresets)
          .where(eq(projectChannelPresets.project_channel_id, ch.id))
          .orderBy(asc(projectChannelPresets.priority), asc(projectChannelPresets.id))
          .all();

        if (chPresets.length > 0) {
          tx.insert(projectChannelPresets)
            .values(
              chPresets.map((p) => ({
                project_channel_id: insertedChannel.id,
                preset_channel_id: p.preset_channel_id,
                priority: p.priority,
              })),
            )
            .run();
        }
      }

      return {
        ...created,
        total_channels: channelsToCopy.length,
        selected_channels: selectedCount,
      };
    });

    setResponseStatus(event, 201);
    return { project };
  } catch (err) {
    setResponseStatus(event, 500);
    return {
      error: err instanceof Error ? err.message : 'Failed to duplicate project.',
    };
  }
});
