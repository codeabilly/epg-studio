import { and, eq, sql } from 'drizzle-orm';
import { db, writeSourceDataInTx, type ParsedChannelInput, type ParsedProgrammeInput } from '../../db';
import { fetchEpgXmlFromUrl } from '../../fetcher';
import {
  channels as channelsTable,
  presetChannels,
  presetChannelSources,
  presets as presetsTable,
  sources as sourcesTable,
} from '../../schema';
import {
  deriveSourceName,
  generateUniquePresetSlug,
  parseUuid,
  sanitizeIconUrl,
} from '../../utils/epg';
import { parseXmltvContent } from '../../xmltv';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const description = typeof body?.description === 'string' ? body.description.trim() : null;

  const hasSourceId =
    body?.sourceId !== undefined && body?.sourceId !== null && body?.sourceId !== '';
  const sourceId = hasSourceId ? parseUuid(body.sourceId) : null;

  const rawXmlUrl = typeof body?.xmlUrl === 'string' ? body.xmlUrl.trim() : '';
  const hasXmlUrl = rawXmlUrl.length > 0;

  const rawXmlContent = typeof body?.xmlContent === 'string' ? body.xmlContent : '';
  const hasXmlContent = rawXmlContent.trim().length > 0;

  if (!name) {
    setResponseStatus(event, 400);
    return { error: 'Preset name is required.' };
  }

  const modeCount =
    Number(hasSourceId) +
    Number(hasXmlUrl) +
    Number(body?.xmlContent !== undefined && body?.xmlContent !== null);
  if (modeCount > 1) {
    setResponseStatus(event, 400);
    return { error: 'Specify only one XML input: sourceId, xmlUrl, or xmlContent.' };
  }

  if (hasSourceId && !sourceId) {
    setResponseStatus(event, 400);
    return { error: 'Invalid source ID.' };
  }

  if (body?.xmlContent !== undefined && body?.xmlContent !== null && !hasXmlContent) {
    setResponseStatus(event, 400);
    return { error: 'Uploaded XML content cannot be empty.' };
  }

  if (sourceId) {
    const source = db
      .select({ id: sourcesTable.id })
      .from(sourcesTable)
      .where(and(eq(sourcesTable.id, sourceId), eq(sourcesTable.user_id, user.id)))
      .get();

    if (!source) {
      setResponseStatus(event, 404);
      return { error: 'Selected XML source not found.' };
    }
  }

  let parsedFromUrl: {
    channels: ParsedChannelInput[];
    programmes: ParsedProgrammeInput[];
    sourceName: string;
    sourceUrl: string;
  } | null = null;

  let uploadedChannelList: Array<{
    xml_id: string;
    display_name: string;
    icon_url: string | null;
  }> | null = null;

  if (hasXmlUrl) {
    try {
      const xmlText = await fetchEpgXmlFromUrl(rawXmlUrl);
      const parsed = parseXmltvContent(xmlText);
      parsedFromUrl = {
        ...parsed,
        sourceName: deriveSourceName(rawXmlUrl),
        sourceUrl: rawXmlUrl,
      };
    } catch (err) {
      setResponseStatus(event, 400);
      return {
        error: err instanceof Error ? err.message : 'Failed to fetch and parse EPG XML URL.',
      };
    }
  } else if (hasXmlContent) {
    try {
      const parsed = parseXmltvContent(rawXmlContent);
      const channelMap = new Map<
        string,
        { xml_id: string; display_name: string; icon_url: string | null }
      >();

      for (const ch of parsed.channels) {
        if (!channelMap.has(ch.xml_id)) {
          channelMap.set(ch.xml_id, {
            xml_id: ch.xml_id,
            display_name: ch.display_name || ch.xml_id,
            icon_url: sanitizeIconUrl(ch.icon_url),
          });
        }
      }
      for (const prog of parsed.programmes) {
        if (!channelMap.has(prog.channel_xml_id)) {
          channelMap.set(prog.channel_xml_id, {
            xml_id: prog.channel_xml_id,
            display_name: prog.channel_xml_id,
            icon_url: null,
          });
        }
      }

      uploadedChannelList = Array.from(channelMap.values());
      if (uploadedChannelList.length === 0) {
        setResponseStatus(event, 400);
        return { error: 'No channels were found in the uploaded XML file.' };
      }
    } catch (err) {
      setResponseStatus(event, 400);
      return {
        error: err instanceof Error ? err.message : 'Failed to parse uploaded XML content.',
      };
    }
  }

  const now = new Date().toISOString();

  const preset = db.transaction((tx) => {
    let resolvedSourceId = sourceId;

    if (parsedFromUrl) {
      const insertedSource = tx
        .insert(sourcesTable)
        .values({
          user_id: user.id,
          name: parsedFromUrl.sourceName,
          url: parsedFromUrl.sourceUrl,
          status: 'fetching',
          created_at: now,
        })
        .returning()
        .get();

      writeSourceDataInTx(
        tx,
        insertedSource.id,
        parsedFromUrl.channels,
        parsedFromUrl.programmes,
      );
      resolvedSourceId = insertedSource.id;
    }

    const slug = generateUniquePresetSlug(tx, name);
    const created = tx
      .insert(presetsTable)
      .values({
        user_id: user.id,
        name,
        slug,
        description: description || null,
        created_at: now,
        updated_at: now,
      })
      .returning()
      .get();

    const CHANNEL_CHUNK_SIZE = 100;

    if (uploadedChannelList) {
      for (let i = 0; i < uploadedChannelList.length; i += CHANNEL_CHUNK_SIZE) {
        const chunk = uploadedChannelList.slice(i, i + CHANNEL_CHUNK_SIZE);
        tx.insert(presetChannels)
          .values(
            chunk.map((ch, idx) => ({
              preset_id: created.id,
              output_channel_id: ch.xml_id,
              output_display_name: ch.display_name || ch.xml_id,
              output_icon_url: ch.icon_url,
              is_selected: 1,
              sort_order: i + idx + 1,
            })),
          )
          .run();
      }

      return {
        ...created,
        total_channels: uploadedChannelList.length,
        selected_channels: uploadedChannelList.length,
      };
    }

    if (!resolvedSourceId) {
      return { ...created, total_channels: 0, selected_channels: 0 };
    }

    const sourceChannels = tx
      .select()
      .from(channelsTable)
      .where(eq(channelsTable.source_id, resolvedSourceId))
      .orderBy(sql`rowid ASC`)
      .all();

    const SOURCE_CHUNK_SIZE = 150;
    const sourceBindings: Array<{
      preset_channel_id: string;
      source_id: string;
      channel_xml_id: string;
      priority: number;
    }> = [];

    for (let i = 0; i < sourceChannels.length; i += CHANNEL_CHUNK_SIZE) {
      const chunk = sourceChannels.slice(i, i + CHANNEL_CHUNK_SIZE);
      const insertedRows = tx
        .insert(presetChannels)
        .values(
          chunk.map((ch, idx) => ({
            preset_id: created.id,
            output_channel_id: ch.xml_id,
            output_display_name: ch.display_name || ch.xml_id,
            output_icon_url: ch.icon_url,
            is_selected: 1,
            sort_order: i + idx + 1,
          })),
        )
        .returning({
          id: presetChannels.id,
          output_channel_id: presetChannels.output_channel_id,
        })
        .all();

      for (const insertedRow of insertedRows) {
        sourceBindings.push({
          preset_channel_id: insertedRow.id,
          source_id: resolvedSourceId,
          channel_xml_id: insertedRow.output_channel_id,
          priority: 0,
        });
      }
    }

    for (let i = 0; i < sourceBindings.length; i += SOURCE_CHUNK_SIZE) {
      tx.insert(presetChannelSources)
        .values(sourceBindings.slice(i, i + SOURCE_CHUNK_SIZE))
        .run();
    }

    return {
      ...created,
      total_channels: sourceChannels.length,
      selected_channels: sourceChannels.length,
    };
  });

  setResponseStatus(event, 201);
  return { preset };
});
