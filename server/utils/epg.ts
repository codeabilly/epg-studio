import { and, asc, desc, eq, gt, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import {
  db,
  type PresetChannelSourceRow,
  type PresetChannelRow,
  type PresetRow,
  type ProgrammeRow,
  type ProjectRow,
  type ProjectChannelRow,
} from '../db';
import {
  channels as channelsTable,
  presetChannels,
  presetChannelSources,
  presets as presetsTable,
  programmes as programmesTable,
  projectChannelPresets,
  projectChannels,
  projects as projectsTable,
  sources as sourcesTable,
} from '../schema';
import {
  generateXmltvString,
  parseXmltvTimestampToIso,
  type ExportChannelSpec,
} from '../xmltv';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseUuid(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!UUID_REGEX.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

export function slugifyPresetName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'preset';
}

export function slugifyProjectName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'project';
}

function getTakenSlugs(
  executor: Pick<typeof db, 'select'>,
  baseSlug: string,
  excludePresetId?: string,
  excludeProjectId?: string,
): Set<string> {
  const presetRows = executor
    .select({ id: presetsTable.id, slug: presetsTable.slug })
    .from(presetsTable)
    .where(sql`(${presetsTable.slug} = ${baseSlug} OR ${presetsTable.slug} LIKE ${`${baseSlug}-%`})`)
    .all();

  const projectRows = executor
    .select({ id: projectsTable.id, slug: projectsTable.slug })
    .from(projectsTable)
    .where(sql`(${projectsTable.slug} = ${baseSlug} OR ${projectsTable.slug} LIKE ${`${baseSlug}-%`})`)
    .all();

  const taken = new Set<string>();
  for (const row of presetRows) {
    if (!excludePresetId || row.id !== excludePresetId) {
      taken.add(row.slug.toLowerCase());
    }
  }
  for (const row of projectRows) {
    if (!excludeProjectId || row.id !== excludeProjectId) {
      taken.add(row.slug.toLowerCase());
    }
  }
  return taken;
}

export function generateUniquePresetSlug(
  executor: Pick<typeof db, 'select'>,
  name: string,
  excludePresetId?: string,
): string {
  const baseSlug = slugifyPresetName(name);
  const taken = getTakenSlugs(executor, baseSlug, excludePresetId, undefined);

  if (!taken.has(baseSlug)) {
    return baseSlug;
  }

  let suffix = 2;
  while (taken.has(`${baseSlug}-${suffix}`)) {
    suffix++;
  }
  return `${baseSlug}-${suffix}`;
}

export function generateUniqueProjectSlug(
  executor: Pick<typeof db, 'select'>,
  name: string,
  excludeProjectId?: string,
): string {
  const baseSlug = slugifyProjectName(name);
  const taken = getTakenSlugs(executor, baseSlug, undefined, excludeProjectId);

  if (!taken.has(baseSlug)) {
    return baseSlug;
  }

  let suffix = 2;
  while (taken.has(`${baseSlug}-${suffix}`)) {
    suffix++;
  }
  return `${baseSlug}-${suffix}`;
}

export function resolvePresetBySlug(slug: unknown, userId: string): PresetRow | null {
  if (typeof slug !== 'string') return null;
  const trimmed = slug.trim().toLowerCase();
  if (!trimmed) return null;

  return (
    db
      .select()
      .from(presetsTable)
      .where(and(eq(presetsTable.slug, trimmed), eq(presetsTable.user_id, userId)))
      .get() ?? null
  );
}

export function resolveProjectBySlug(slug: unknown, userId: string): ProjectRow | null {
  if (typeof slug !== 'string') return null;
  const trimmed = slug.trim().toLowerCase();
  if (!trimmed) return null;

  return (
    db
      .select()
      .from(projectsTable)
      .where(and(eq(projectsTable.slug, trimmed), eq(projectsTable.user_id, userId)))
      .get() ?? null
  );
}

export function parseEpgFeedFilename(
  rawFile: unknown,
): { slug: string; format: 'xml' | 'gz' } | null {
  if (typeof rawFile !== 'string') return null;
  const trimmed = rawFile.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (lower.endsWith('.xml.gz')) {
    const slug = trimmed.slice(0, -'.xml.gz'.length).trim();
    return slug ? { slug, format: 'gz' } : null;
  }
  if (lower.endsWith('.xml')) {
    const slug = trimmed.slice(0, -'.xml'.length).trim();
    return slug ? { slug, format: 'xml' } : null;
  }
  return null;
}

export function resolvePreset(idOrSlug: unknown, userId?: string): PresetRow | null {
  if (typeof idOrSlug !== 'string') return null;
  const trimmed = idOrSlug.trim();
  if (!trimmed) return null;

  const uuid = parseUuid(trimmed);
  if (uuid) {
    const byId = db
      .select()
      .from(presetsTable)
      .where(
        userId
          ? and(eq(presetsTable.id, uuid), eq(presetsTable.user_id, userId))
          : eq(presetsTable.id, uuid),
      )
      .get();
    if (byId) return byId;
  }

  return (
    db
      .select()
      .from(presetsTable)
      .where(
        userId
          ? and(eq(presetsTable.slug, trimmed.toLowerCase()), eq(presetsTable.user_id, userId))
          : eq(presetsTable.slug, trimmed.toLowerCase()),
      )
      .get() ?? null
  );
}

export function resolveProject(idOrSlug: unknown, userId?: string): ProjectRow | null {
  if (typeof idOrSlug !== 'string') return null;
  const trimmed = idOrSlug.trim();
  if (!trimmed) return null;

  const uuid = parseUuid(trimmed);
  if (uuid) {
    const byId = db
      .select()
      .from(projectsTable)
      .where(
        userId
          ? and(eq(projectsTable.id, uuid), eq(projectsTable.user_id, userId))
          : eq(projectsTable.id, uuid),
      )
      .get();
    if (byId) return byId;
  }

  return (
    db
      .select()
      .from(projectsTable)
      .where(
        userId
          ? and(eq(projectsTable.slug, trimmed.toLowerCase()), eq(projectsTable.user_id, userId))
          : eq(projectsTable.slug, trimmed.toLowerCase()),
      )
      .get() ?? null
  );
}

export function assertOwnedSources(
  executor: Pick<typeof db, 'select'>,
  sourceIds: string[],
  userId: string,
): void {
  const uniqueIds = Array.from(new Set(sourceIds));
  if (uniqueIds.length === 0) return;

  const ownedRows = executor
    .select({ id: sourcesTable.id })
    .from(sourcesTable)
    .where(and(eq(sourcesTable.user_id, userId), inArray(sourcesTable.id, uniqueIds)))
    .all();

  if (ownedRows.length !== uniqueIds.length) {
    throw new Error('One or more selected XML sources were not found.');
  }
}

export function slugifyFilename(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'epg-export';
}

export function parsePositiveInt(val: unknown): number | null {
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

export function deriveSourceName(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const tail = parsed.pathname.split('/').filter(Boolean).pop();
    return tail ? `${parsed.hostname} (${tail})` : parsed.hostname;
  } catch {
    return 'EPG Source';
  }
}

export function sanitizeIconUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

export interface NowPlayingPreview {
  title: string;
  sub_title: string | null;
  description: string | null;
  start_iso: string | null;
  stop_iso: string | null;
  start_time: string;
  stop_time: string;
}

export function lookupNowPlayingBySourceChannels(
  channelsBySource: Map<string, Set<string>>,
): Map<string, NowPlayingPreview> {
  const nowIso = new Date().toISOString();
  const nowPlayingByKey = new Map<string, NowPlayingPreview>();

  const CHUNK_SIZE = 200;
  for (const [sid, xmlIdSet] of channelsBySource.entries()) {
    const xmlIds = Array.from(xmlIdSet);
    for (let i = 0; i < xmlIds.length; i += CHUNK_SIZE) {
      const chunk = xmlIds.slice(i, i + CHUNK_SIZE);
      const liveRows = db
        .select({
          channel_xml_id: programmesTable.channel_xml_id,
          title: programmesTable.title,
          sub_title: programmesTable.sub_title,
          description: programmesTable.description,
          start_iso: programmesTable.start_iso,
          stop_iso: programmesTable.stop_iso,
          start_time: programmesTable.start_time,
          stop_time: programmesTable.stop_time,
        })
        .from(programmesTable)
        .where(
          and(
            eq(programmesTable.source_id, sid),
            inArray(programmesTable.channel_xml_id, chunk),
            isNotNull(programmesTable.start_iso),
            isNotNull(programmesTable.stop_iso),
            lte(programmesTable.start_iso, nowIso),
            gt(programmesTable.stop_iso, nowIso),
          ),
        )
        .orderBy(desc(programmesTable.start_iso))
        .all();

      for (const prog of liveRows) {
        const key = `${sid}\0${prog.channel_xml_id}`;
        if (!nowPlayingByKey.has(key)) {
          nowPlayingByKey.set(key, {
            title: prog.title,
            sub_title: prog.sub_title,
            description: prog.description,
            start_iso: prog.start_iso,
            stop_iso: prog.stop_iso,
            start_time: prog.start_time,
            stop_time: prog.stop_time,
          });
        }
      }
    }
  }

  return nowPlayingByKey;
}

export function hydratePresetChannels(presetId: string, userId?: string) {
  const rows = db
    .select()
    .from(presetChannels)
    .where(eq(presetChannels.preset_id, presetId))
    .orderBy(asc(presetChannels.sort_order), asc(presetChannels.id))
    .all();

  const sourceRows = db
    .select({
      id: presetChannelSources.id,
      preset_channel_id: presetChannelSources.preset_channel_id,
      source_id: presetChannelSources.source_id,
      channel_xml_id: presetChannelSources.channel_xml_id,
      priority: presetChannelSources.priority,
      source_name: sourcesTable.name,
      channel_display_name: channelsTable.display_name,
      programme_count: sql<number>`COALESCE(${channelsTable.programme_count}, 0)`,
    })
    .from(presetChannelSources)
    .innerJoin(presetChannels, eq(presetChannels.id, presetChannelSources.preset_channel_id))
    .innerJoin(sourcesTable, eq(sourcesTable.id, presetChannelSources.source_id))
    .leftJoin(
      channelsTable,
      and(
        eq(channelsTable.source_id, presetChannelSources.source_id),
        eq(channelsTable.xml_id, presetChannelSources.channel_xml_id),
      ),
    )
    .where(
      userId
        ? and(eq(presetChannels.preset_id, presetId), eq(sourcesTable.user_id, userId))
        : eq(presetChannels.preset_id, presetId),
    )
    .orderBy(asc(presetChannelSources.priority), asc(presetChannelSources.id))
    .all();

  const sourcesByChannelId = new Map<
    string,
    Array<
      PresetChannelSourceRow & {
        source_name: string;
        channel_display_name: string | null;
        programme_count: number;
        is_active_winner: boolean;
      }
    >
  >();

  for (const sr of sourceRows) {
    const list = sourcesByChannelId.get(sr.preset_channel_id) ?? [];
    list.push({ ...sr, is_active_winner: false });
    sourcesByChannelId.set(sr.preset_channel_id, list);
  }

  const resolvedRows = rows.map((row) => {
    const list = sourcesByChannelId.get(row.id) ?? [];
    const winner = list.find((s) => s.programme_count > 0) ?? null;
    if (winner) {
      winner.is_active_winner = true;
    }
    return {
      row,
      list,
      winner,
    };
  });

  const winnersBySource = new Map<string, Set<string>>();
  for (const item of resolvedRows) {
    if (!item.winner) continue;
    const set = winnersBySource.get(item.winner.source_id) ?? new Set<string>();
    set.add(item.winner.channel_xml_id);
    winnersBySource.set(item.winner.source_id, set);
  }

  const nowPlayingByKey = lookupNowPlayingBySourceChannels(winnersBySource);

  return resolvedRows.map(({ row, list, winner }) => ({
    ...row,
    sources: list,
    active_source_name: winner ? winner.source_name : list[0]?.source_name ?? null,
    active_channel_xml_id: winner ? winner.channel_xml_id : list[0]?.channel_xml_id ?? null,
    active_programme_count: winner ? winner.programme_count : 0,
    now_playing: winner
      ? (nowPlayingByKey.get(`${winner.source_id}\0${winner.channel_xml_id}`) ?? null)
      : null,
  }));
}

export function normalizeSourceInputList(item: Record<string, unknown>): Array<{
  source_id: string;
  channel_xml_id: string;
}> {
  const result: Array<{ source_id: string; channel_xml_id: string }> = [];

  if (Array.isArray(item?.sources)) {
    for (const s of item.sources) {
      if (!s || typeof s !== 'object') continue;
      const obj = s as Record<string, unknown>;
      const sourceId = parseUuid(obj.source_id);
      const xmlId = typeof obj.channel_xml_id === 'string' ? obj.channel_xml_id.trim() : '';
      if (sourceId && xmlId) {
        result.push({ source_id: sourceId, channel_xml_id: xmlId });
      }
    }
  } else {
    const primarySourceId = parseUuid(item?.primary_source_id);
    const primaryXmlId =
      typeof item?.primary_channel_xml_id === 'string' ? item.primary_channel_xml_id.trim() : '';
    if (primarySourceId && primaryXmlId) {
      result.push({ source_id: primarySourceId, channel_xml_id: primaryXmlId });
    }
    const fallbackSourceId = parseUuid(item?.fallback_source_id);
    const fallbackXmlId =
      typeof item?.fallback_channel_xml_id === 'string'
        ? item.fallback_channel_xml_id.trim()
        : '';
    if (fallbackSourceId && fallbackXmlId) {
      result.push({ source_id: fallbackSourceId, channel_xml_id: fallbackXmlId });
    }
  }

  return result;
}

export function hasProgrammeEndingInFuture(
  progs: Array<Pick<ProgrammeRow, 'stop_iso' | 'stop_time'>>,
  nowMs = Date.now(),
): boolean {
  for (const p of progs) {
    const stopIso = p.stop_iso ?? parseXmltvTimestampToIso(p.stop_time);
    if (!stopIso) continue;
    const stopMs = Date.parse(stopIso);
    if (Number.isFinite(stopMs) && stopMs > nowMs) {
      return true;
    }
  }
  return false;
}

export function buildExportForPreset(
  presetIdOrSlug: string,
  explicitChannelIds: string[] | null,
  userId?: string,
  slugOnly = false,
): {
  preset: PresetRow;
  xml: string;
  channelCount: number;
  programmeCount: number;
} {
  const preset =
    slugOnly && userId
      ? resolvePresetBySlug(presetIdOrSlug, userId)
      : resolvePreset(presetIdOrSlug, userId);
  if (!preset) {
    throw new Error('Preset not found.');
  }
  const presetId = preset.id;
  const nowMs = Date.now();

  let selectedRows: PresetChannelRow[];
  if (explicitChannelIds && explicitChannelIds.length > 0) {
    selectedRows = db
      .select()
      .from(presetChannels)
      .where(
        and(
          eq(presetChannels.preset_id, presetId),
          inArray(presetChannels.id, explicitChannelIds),
        ),
      )
      .orderBy(asc(presetChannels.sort_order), asc(presetChannels.id))
      .all();
  } else {
    selectedRows = db
      .select()
      .from(presetChannels)
      .where(and(eq(presetChannels.preset_id, presetId), eq(presetChannels.is_selected, 1)))
      .orderBy(asc(presetChannels.sort_order), asc(presetChannels.id))
      .all();
  }

  const exportChannels: ExportChannelSpec[] = [];
  const seenExportChannelIds = new Set<string>();
  const exportProgrammes: Array<ProgrammeRow & { output_channel_id: string }> = [];

  for (const row of selectedRows) {
    const candidates = db
      .select({
        source_id: presetChannelSources.source_id,
        channel_xml_id: presetChannelSources.channel_xml_id,
      })
      .from(presetChannelSources)
      .innerJoin(sourcesTable, eq(sourcesTable.id, presetChannelSources.source_id))
      .where(
        userId
          ? and(
              eq(presetChannelSources.preset_channel_id, row.id),
              eq(sourcesTable.user_id, userId),
            )
          : eq(presetChannelSources.preset_channel_id, row.id),
      )
      .orderBy(asc(presetChannelSources.priority), asc(presetChannelSources.id))
      .all();

    let sourceProgs: ProgrammeRow[] = [];
    let usedSourceId: string | null = null;
    let usedChannelXmlId: string | null = null;

    for (const candidate of candidates) {
      const progs = db
        .select()
        .from(programmesTable)
        .where(
          and(
            eq(programmesTable.source_id, candidate.source_id),
            eq(programmesTable.channel_xml_id, candidate.channel_xml_id),
          ),
        )
        .orderBy(sql`COALESCE(${programmesTable.start_iso}, ${programmesTable.start_time}) ASC`)
        .all();

      if (progs.length > 0 && hasProgrammeEndingInFuture(progs, nowMs)) {
        sourceProgs = progs;
        usedSourceId = candidate.source_id;
        usedChannelXmlId = candidate.channel_xml_id;
        break;
      }
    }

    if (sourceProgs.length === 0) {
      continue;
    }

    const chMeta =
      usedSourceId !== null && usedChannelXmlId !== null
        ? db
            .select({
              icon_url: channelsTable.icon_url,
              channel_url: channelsTable.channel_url,
            })
            .from(channelsTable)
            .where(
              and(
                eq(channelsTable.source_id, usedSourceId),
                eq(channelsTable.xml_id, usedChannelXmlId),
              ),
            )
            .get()
        : undefined;

    const customChannelId = row.output_channel_id.trim();
    const customChannelName = row.output_display_name.trim() || customChannelId;

    if (!seenExportChannelIds.has(customChannelId)) {
      seenExportChannelIds.add(customChannelId);
      exportChannels.push({
        output_channel_id: customChannelId,
        output_display_name: customChannelName,
        output_icon_url: row.output_icon_url ?? chMeta?.icon_url ?? null,
        channel_url: chMeta?.channel_url ?? null,
      });
    }

    for (const p of sourceProgs) {
      exportProgrammes.push({
        ...p,
        output_channel_id: customChannelId,
      });
    }
  }

  const xml = generateXmltvString(
    exportChannels,
    exportProgrammes,
    `EPG Studio (${preset.name})`,
  );

  return {
    preset,
    xml,
    channelCount: exportChannels.length,
    programmeCount: exportProgrammes.length,
  };
}

export function parseQueryChannelIds(raw: unknown): string[] | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const ids = raw
    .split(',')
    .map((s) => parseUuid(s.trim()))
    .filter((v): v is string => v !== null);
  return ids.length > 0 ? ids : null;
}

export function assertOwnedPresetChannels(
  executor: Pick<typeof db, 'select'>,
  presetChannelIds: string[],
  userId: string,
): void {
  const uniqueIds = Array.from(new Set(presetChannelIds));
  if (uniqueIds.length === 0) return;

  const ownedRows = executor
    .select({ id: presetChannels.id })
    .from(presetChannels)
    .innerJoin(presetsTable, eq(presetsTable.id, presetChannels.preset_id))
    .where(and(eq(presetsTable.user_id, userId), inArray(presetChannels.id, uniqueIds)))
    .all();

  if (ownedRows.length !== uniqueIds.length) {
    throw new Error('One or more selected preset channels were not found.');
  }
}

export function normalizePresetChannelInputList(item: Record<string, unknown>): string[] {
  const result: string[] = [];

  if (Array.isArray(item?.presets)) {
    for (const entry of item.presets) {
      if (typeof entry === 'string') {
        const id = parseUuid(entry);
        if (id) result.push(id);
        continue;
      }
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const id = parseUuid(obj.preset_channel_id ?? obj.id);
      if (id) result.push(id);
    }
  } else if (Array.isArray(item?.preset_channel_ids)) {
    for (const raw of item.preset_channel_ids) {
      const id = parseUuid(raw);
      if (id) result.push(id);
    }
  }

  return Array.from(new Set(result));
}

export interface HydratedPresetChannelOption {
  id: string;
  preset_id: string;
  preset_name: string;
  preset_slug: string;
  output_channel_id: string;
  output_display_name: string;
  output_icon_url: string | null;
  sources_count: number;
  active_source_name: string | null;
  active_channel_xml_id: string | null;
  active_programme_count: number;
  now_playing: NowPlayingPreview | null;
}

export function hydrateUserPresetChannels(
  userId: string,
  options?: { presetId?: string | null; presetChannelIds?: string[]; query?: string },
): HydratedPresetChannelOption[] {
  const conditions = [eq(presetsTable.user_id, userId)];
  if (options?.presetId) {
    conditions.push(eq(presetsTable.id, options.presetId));
  }
  if (options?.presetChannelIds && options.presetChannelIds.length > 0) {
    conditions.push(inArray(presetChannels.id, options.presetChannelIds));
  }

  const baseRows = db
    .select({
      id: presetChannels.id,
      preset_id: presetChannels.preset_id,
      preset_name: presetsTable.name,
      preset_slug: presetsTable.slug,
      output_channel_id: presetChannels.output_channel_id,
      output_display_name: presetChannels.output_display_name,
      output_icon_url: presetChannels.output_icon_url,
    })
    .from(presetChannels)
    .innerJoin(presetsTable, eq(presetsTable.id, presetChannels.preset_id))
    .where(and(...conditions))
    .orderBy(asc(presetsTable.name), asc(presetChannels.sort_order), asc(presetChannels.id))
    .all();

  if (baseRows.length === 0) return [];

  const pcIds = baseRows.map((r) => r.id);
  const sourceRows: Array<{
    preset_channel_id: string;
    source_id: string;
    channel_xml_id: string;
    source_name: string;
    programme_count: number;
  }> = [];

  const CHUNK_SIZE = 200;
  for (let i = 0; i < pcIds.length; i += CHUNK_SIZE) {
    const chunkIds = pcIds.slice(i, i + CHUNK_SIZE);
    const chunkRows = db
      .select({
        preset_channel_id: presetChannelSources.preset_channel_id,
        source_id: presetChannelSources.source_id,
        channel_xml_id: presetChannelSources.channel_xml_id,
        source_name: sourcesTable.name,
        programme_count: sql<number>`COALESCE(${channelsTable.programme_count}, 0)`,
      })
      .from(presetChannelSources)
      .innerJoin(sourcesTable, eq(sourcesTable.id, presetChannelSources.source_id))
      .leftJoin(
        channelsTable,
        and(
          eq(channelsTable.source_id, presetChannelSources.source_id),
          eq(channelsTable.xml_id, presetChannelSources.channel_xml_id),
        ),
      )
      .where(
        and(
          inArray(presetChannelSources.preset_channel_id, chunkIds),
          eq(sourcesTable.user_id, userId),
        ),
      )
      .orderBy(asc(presetChannelSources.priority), asc(presetChannelSources.id))
      .all();
    sourceRows.push(...chunkRows);
  }

  const sourcesByPcId = new Map<string, typeof sourceRows>();
  for (const sr of sourceRows) {
    const list = sourcesByPcId.get(sr.preset_channel_id) ?? [];
    list.push(sr);
    sourcesByPcId.set(sr.preset_channel_id, list);
  }

  const resolved = baseRows.map((row) => {
    const list = sourcesByPcId.get(row.id) ?? [];
    const winner = list.find((s) => s.programme_count > 0) ?? null;
    return { row, list, winner };
  });

  const winnersBySource = new Map<string, Set<string>>();
  for (const item of resolved) {
    if (!item.winner) continue;
    const set = winnersBySource.get(item.winner.source_id) ?? new Set<string>();
    set.add(item.winner.channel_xml_id);
    winnersBySource.set(item.winner.source_id, set);
  }

  const nowPlayingByKey = lookupNowPlayingBySourceChannels(winnersBySource);

  const hydrated: HydratedPresetChannelOption[] = resolved.map(({ row, list, winner }) => ({
    id: row.id,
    preset_id: row.preset_id,
    preset_name: row.preset_name,
    preset_slug: row.preset_slug,
    output_channel_id: row.output_channel_id,
    output_display_name: row.output_display_name,
    output_icon_url: row.output_icon_url,
    sources_count: list.length,
    active_source_name: winner ? winner.source_name : list[0]?.source_name ?? null,
    active_channel_xml_id: winner ? winner.channel_xml_id : list[0]?.channel_xml_id ?? null,
    active_programme_count: winner ? winner.programme_count : 0,
    now_playing: winner
      ? (nowPlayingByKey.get(`${winner.source_id}\0${winner.channel_xml_id}`) ?? null)
      : null,
  }));

  const q = options?.query?.trim().toLowerCase();
  if (!q) return hydrated;

  return hydrated.filter(
    (item) =>
      item.output_display_name.toLowerCase().includes(q) ||
      item.output_channel_id.toLowerCase().includes(q) ||
      item.preset_name.toLowerCase().includes(q) ||
      (item.active_source_name?.toLowerCase().includes(q) ?? false) ||
      (item.now_playing?.title.toLowerCase().includes(q) ?? false) ||
      (item.now_playing?.sub_title?.toLowerCase().includes(q) ?? false),
  );
}

export function hydrateProjectChannels(projectId: string, userId: string) {
  const rows: ProjectChannelRow[] = db
    .select()
    .from(projectChannels)
    .where(eq(projectChannels.project_id, projectId))
    .orderBy(asc(projectChannels.sort_order), asc(projectChannels.id))
    .all();

  if (rows.length === 0) return [];

  const bindingRows = db
    .select({
      id: projectChannelPresets.id,
      project_channel_id: projectChannelPresets.project_channel_id,
      preset_channel_id: projectChannelPresets.preset_channel_id,
      priority: projectChannelPresets.priority,
    })
    .from(projectChannelPresets)
    .innerJoin(projectChannels, eq(projectChannels.id, projectChannelPresets.project_channel_id))
    .innerJoin(presetChannels, eq(presetChannels.id, projectChannelPresets.preset_channel_id))
    .innerJoin(presetsTable, eq(presetsTable.id, presetChannels.preset_id))
    .where(and(eq(projectChannels.project_id, projectId), eq(presetsTable.user_id, userId)))
    .orderBy(asc(projectChannelPresets.priority), asc(projectChannelPresets.id))
    .all();

  const referencedPcIds = Array.from(new Set(bindingRows.map((b) => b.preset_channel_id)));
  const pcById = new Map<string, HydratedPresetChannelOption>();
  if (referencedPcIds.length > 0) {
    for (const opt of hydrateUserPresetChannels(userId, { presetChannelIds: referencedPcIds })) {
      pcById.set(opt.id, opt);
    }
  }

  type HydratedBinding = {
    id: string;
    project_channel_id: string;
    preset_channel_id: string;
    priority: number;
    preset_id: string;
    preset_name: string;
    preset_slug: string;
    preset_channel_display_name: string;
    preset_channel_output_id: string;
    sources_count: number;
    active_source_name: string | null;
    active_channel_xml_id: string | null;
    active_programme_count: number;
    now_playing: NowPlayingPreview | null;
    is_active_winner: boolean;
  };

  const bindingsByChannelId = new Map<string, HydratedBinding[]>();
  for (const br of bindingRows) {
    const pc = pcById.get(br.preset_channel_id);
    if (!pc) continue;
    const list = bindingsByChannelId.get(br.project_channel_id) ?? [];
    list.push({
      id: br.id,
      project_channel_id: br.project_channel_id,
      preset_channel_id: br.preset_channel_id,
      priority: br.priority,
      preset_id: pc.preset_id,
      preset_name: pc.preset_name,
      preset_slug: pc.preset_slug,
      preset_channel_display_name: pc.output_display_name,
      preset_channel_output_id: pc.output_channel_id,
      sources_count: pc.sources_count,
      active_source_name: pc.active_source_name,
      active_channel_xml_id: pc.active_channel_xml_id,
      active_programme_count: pc.active_programme_count,
      now_playing: pc.now_playing,
      is_active_winner: false,
    });
    bindingsByChannelId.set(br.project_channel_id, list);
  }

  return rows.map((row) => {
    const list = bindingsByChannelId.get(row.id) ?? [];
    const winner = list.find((item) => item.active_programme_count > 0) ?? null;
    if (winner) {
      winner.is_active_winner = true;
    }

    return {
      ...row,
      presets: list,
      active_preset_name: winner ? winner.preset_name : list[0]?.preset_name ?? null,
      active_preset_channel_name: winner
        ? winner.preset_channel_display_name
        : list[0]?.preset_channel_display_name ?? null,
      active_source_name: winner ? winner.active_source_name : list[0]?.active_source_name ?? null,
      active_channel_xml_id: winner
        ? winner.active_channel_xml_id
        : list[0]?.active_channel_xml_id ?? null,
      active_programme_count: winner ? winner.active_programme_count : 0,
      now_playing: winner ? winner.now_playing : null,
    };
  });
}

export function buildExportForProject(
  projectIdOrSlug: string,
  explicitChannelIds: string[] | null,
  userId?: string,
  slugOnly = false,
): {
  project: ProjectRow;
  xml: string;
  channelCount: number;
  programmeCount: number;
} {
  const project =
    slugOnly && userId
      ? resolveProjectBySlug(projectIdOrSlug, userId)
      : resolveProject(projectIdOrSlug, userId);
  if (!project) {
    throw new Error('Project not found.');
  }
  const projectId = project.id;
  const ownerId = userId ?? project.user_id ?? undefined;
  const nowMs = Date.now();

  let selectedRows: ProjectChannelRow[];
  if (explicitChannelIds && explicitChannelIds.length > 0) {
    selectedRows = db
      .select()
      .from(projectChannels)
      .where(
        and(
          eq(projectChannels.project_id, projectId),
          inArray(projectChannels.id, explicitChannelIds),
        ),
      )
      .orderBy(asc(projectChannels.sort_order), asc(projectChannels.id))
      .all();
  } else {
    selectedRows = db
      .select()
      .from(projectChannels)
      .where(and(eq(projectChannels.project_id, projectId), eq(projectChannels.is_selected, 1)))
      .orderBy(asc(projectChannels.sort_order), asc(projectChannels.id))
      .all();
  }

  const exportChannels: ExportChannelSpec[] = [];
  const seenExportChannelIds = new Set<string>();
  const exportProgrammes: Array<ProgrammeRow & { output_channel_id: string }> = [];

  for (const row of selectedRows) {
    const presetBindings = db
      .select({
        preset_channel_id: projectChannelPresets.preset_channel_id,
        preset_icon_url: presetChannels.output_icon_url,
      })
      .from(projectChannelPresets)
      .innerJoin(presetChannels, eq(presetChannels.id, projectChannelPresets.preset_channel_id))
      .innerJoin(presetsTable, eq(presetsTable.id, presetChannels.preset_id))
      .where(
        ownerId
          ? and(
              eq(projectChannelPresets.project_channel_id, row.id),
              eq(presetsTable.user_id, ownerId),
            )
          : eq(projectChannelPresets.project_channel_id, row.id),
      )
      .orderBy(asc(projectChannelPresets.priority), asc(projectChannelPresets.id))
      .all();

    let sourceProgs: ProgrammeRow[] = [];
    let usedSourceId: string | null = null;
    let usedChannelXmlId: string | null = null;
    let usedPresetIconUrl: string | null = null;

    for (const binding of presetBindings) {
      const candidates = db
        .select({
          source_id: presetChannelSources.source_id,
          channel_xml_id: presetChannelSources.channel_xml_id,
        })
        .from(presetChannelSources)
        .innerJoin(sourcesTable, eq(sourcesTable.id, presetChannelSources.source_id))
        .where(
          ownerId
            ? and(
                eq(presetChannelSources.preset_channel_id, binding.preset_channel_id),
                eq(sourcesTable.user_id, ownerId),
              )
            : eq(presetChannelSources.preset_channel_id, binding.preset_channel_id),
        )
        .orderBy(asc(presetChannelSources.priority), asc(presetChannelSources.id))
        .all();

      for (const candidate of candidates) {
        const progs = db
          .select()
          .from(programmesTable)
          .where(
            and(
              eq(programmesTable.source_id, candidate.source_id),
              eq(programmesTable.channel_xml_id, candidate.channel_xml_id),
            ),
          )
          .orderBy(sql`COALESCE(${programmesTable.start_iso}, ${programmesTable.start_time}) ASC`)
          .all();

        if (progs.length > 0 && hasProgrammeEndingInFuture(progs, nowMs)) {
          sourceProgs = progs;
          usedSourceId = candidate.source_id;
          usedChannelXmlId = candidate.channel_xml_id;
          usedPresetIconUrl = binding.preset_icon_url;
          break;
        }
      }

      if (sourceProgs.length > 0) {
        break;
      }
    }

    if (sourceProgs.length === 0) {
      continue;
    }

    const chMeta =
      usedSourceId !== null && usedChannelXmlId !== null
        ? db
            .select({
              icon_url: channelsTable.icon_url,
              channel_url: channelsTable.channel_url,
            })
            .from(channelsTable)
            .where(
              and(
                eq(channelsTable.source_id, usedSourceId),
                eq(channelsTable.xml_id, usedChannelXmlId),
              ),
            )
            .get()
        : undefined;

    const customChannelId = row.output_channel_id.trim();
    const customChannelName = row.output_display_name.trim() || customChannelId;

    if (!seenExportChannelIds.has(customChannelId)) {
      seenExportChannelIds.add(customChannelId);
      exportChannels.push({
        output_channel_id: customChannelId,
        output_display_name: customChannelName,
        output_icon_url: row.output_icon_url ?? usedPresetIconUrl ?? chMeta?.icon_url ?? null,
        channel_url: chMeta?.channel_url ?? null,
      });
    }

    for (const p of sourceProgs) {
      exportProgrammes.push({
        ...p,
        output_channel_id: customChannelId,
      });
    }
  }

  const xml = generateXmltvString(
    exportChannels,
    exportProgrammes,
    `EPG Studio (${project.name})`,
  );

  return {
    project,
    xml,
    channelCount: exportChannels.length,
    programmeCount: exportProgrammes.length,
  };
}

export function buildExportForFeed(
  idOrSlug: string,
  explicitChannelIds: string[] | null,
  userId?: string,
  slugOnly = false,
): {
  kind: 'project' | 'preset';
  entity: ProjectRow | PresetRow;
  xml: string;
  channelCount: number;
  programmeCount: number;
} {
  const project =
    slugOnly && userId
      ? resolveProjectBySlug(idOrSlug, userId)
      : resolveProject(idOrSlug, userId);

  if (project) {
    const res = buildExportForProject(idOrSlug, explicitChannelIds, userId, slugOnly);
    return {
      kind: 'project',
      entity: res.project,
      xml: res.xml,
      channelCount: res.channelCount,
      programmeCount: res.programmeCount,
    };
  }

  const presetRes = buildExportForPreset(idOrSlug, explicitChannelIds, userId, slugOnly);
  return {
    kind: 'preset',
    entity: presetRes.preset,
    xml: presetRes.xml,
    channelCount: presetRes.channelCount,
    programmeCount: presetRes.programmeCount,
  };
}
