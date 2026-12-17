import { XMLParser } from 'fast-xml-parser';
import type {
  ChannelRow,
  ParsedChannelInput,
  ParsedProgrammeInput,
  ProgrammeRow,
} from './db';

function sanitizeSafeUrl(raw: unknown): string | null {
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

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function extractText(node: unknown): { text: string; lang: string | null } {
  if (node === undefined || node === null) return { text: '', lang: null };
  if (typeof node === 'string' || typeof node === 'number' || typeof node === 'boolean') {
    return { text: String(node).trim(), lang: null };
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      const res = extractText(item);
      if (res.text) return res;
    }
    return { text: '', lang: null };
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    const rawText = obj['#text'] ?? obj['value'] ?? '';
    const lang = typeof obj['@_lang'] === 'string' ? obj['@_lang'] : null;
    return { text: String(rawText).trim(), lang };
  }
  return { text: '', lang: null };
}

function extractCategories(node: unknown): string | null {
  const items = asArray(node)
    .map((item) => extractText(item).text)
    .filter(Boolean);
  return items.length > 0 ? items.join(', ') : null;
}

function extractEpisodeNum(node: unknown): string | null {
  const items = asArray(node);
  for (const item of items) {
    const { text } = extractText(item);
    if (text) return text;
  }
  return null;
}

function extractIcon(node: unknown): string | null {
  const items = asArray(node);
  for (const item of items) {
    if (typeof item === 'string') {
      const safe = sanitizeSafeUrl(item);
      if (safe) return safe;
    } else if (item && typeof item === 'object') {
      const src = (item as Record<string, unknown>)['@_src'];
      const safe = sanitizeSafeUrl(src);
      if (safe) return safe;
    }
  }
  return null;
}

function extractRating(node: unknown): string | null {
  const items = asArray(node);
  for (const item of items) {
    if (item && typeof item === 'object') {
      const val = extractText((item as Record<string, unknown>)['value']).text;
      if (val) return val;
    }
    const direct = extractText(item).text;
    if (direct) return direct;
  }
  return null;
}

/**
 * Parses XMLTV timestamp (e.g. "20261214083000 +0000" or "20261214083000 -0500" or "202612140830")
 * into an ISO-8601 UTC string for sorting/filtering.
 */
export function parseXmltvTimestampToIso(ts: string): string | null {
  const trimmed = ts.trim();
  const match = trimmed.match(
    /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\s*([+-])(\d{2})(\d{2}))?/,
  );
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;

  let offsetMinutes = 0;
  if (match[7] && match[8] && match[9]) {
    const sign = match[7] === '-' ? -1 : 1;
    const offH = Number(match[8]);
    const offM = Number(match[9]);
    offsetMinutes = sign * (offH * 60 + offM);
  }

  const utcMs = Date.UTC(year, month - 1, day, hour, minute, second) - offsetMinutes * 60_000;
  if (Number.isNaN(utcMs)) return null;
  return new Date(utcMs).toISOString();
}

export function parseXmltvContent(xmlText: string): {
  channels: ParsedChannelInput[];
  programmes: ParsedProgrammeInput[];
} {
  const trimmed = xmlText.trim();
  if (!trimmed) {
    throw new Error('XML content is empty.');
  }

  // Block custom DTD ENTITY declarations to prevent XXE / billion-laughs expansion
  if (/<!ENTITY\b/i.test(trimmed)) {
    throw new Error('XML files containing <!ENTITY declarations are not allowed.');
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    textNodeName: '#text',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    processEntities: true,
  });

  let parsed: Record<string, unknown>;
  try {
    parsed = parser.parse(trimmed) as Record<string, unknown>;
  } catch (err) {
    throw new Error(
      `Invalid XML syntax: ${err instanceof Error ? err.message : 'Unable to parse XML'}`,
    );
  }

  const tvNode = parsed?.tv as Record<string, unknown> | undefined;
  if (!tvNode || typeof tvNode !== 'object') {
    throw new Error('Invalid XMLTV file: missing root <tv> element.');
  }

  const rawChannels = asArray<Record<string, unknown>>(
    tvNode.channel as Record<string, unknown> | Record<string, unknown>[] | undefined,
  );
  const rawProgrammes = asArray<Record<string, unknown>>(
    tvNode.programme as Record<string, unknown> | Record<string, unknown>[] | undefined,
  );

  const channels: ParsedChannelInput[] = [];
  for (const ch of rawChannels) {
    if (!ch || typeof ch !== 'object') continue;
    const xmlId = typeof ch['@_id'] === 'string' ? ch['@_id'].trim() : '';
    if (!xmlId) continue;

    const displayName = extractText(ch['display-name']).text || xmlId;
    const iconUrl = extractIcon(ch['icon']);
    const channelUrl = sanitizeSafeUrl(extractText(ch['url']).text);

    channels.push({
      xml_id: xmlId,
      display_name: displayName,
      icon_url: iconUrl,
      channel_url: channelUrl,
    });
  }

  const programmes: ParsedProgrammeInput[] = [];
  for (const prog of rawProgrammes) {
    if (!prog || typeof prog !== 'object') continue;
    const channelXmlId = typeof prog['@_channel'] === 'string' ? prog['@_channel'].trim() : '';
    const startTime = typeof prog['@_start'] === 'string' ? prog['@_start'].trim() : '';
    const stopTime = typeof prog['@_stop'] === 'string' ? prog['@_stop'].trim() : '';

    if (!channelXmlId || !startTime) continue;

    const titleRes = extractText(prog['title']);
    const title = titleRes.text || 'Untitled Programme';
    const subTitle = extractText(prog['sub-title']).text || null;
    const description = extractText(prog['desc']).text || null;
    const category = extractCategories(prog['category']);
    const episodeNum = extractEpisodeNum(prog['episode-num']);
    const iconUrl = extractIcon(prog['icon']);
    const rating = extractRating(prog['rating']);

    const resolvedStop = stopTime || startTime;

    programmes.push({
      channel_xml_id: channelXmlId,
      start_time: startTime,
      stop_time: resolvedStop,
      start_iso: parseXmltvTimestampToIso(startTime),
      stop_iso: parseXmltvTimestampToIso(resolvedStop),
      title,
      sub_title: subTitle,
      description,
      category,
      episode_num: episodeNum,
      icon_url: iconUrl,
      rating,
      lang: titleRes.lang,
    });
  }

  if (channels.length === 0 && programmes.length === 0) {
    throw new Error('No <channel> or <programme> entries were found in this XMLTV file.');
  }

  return { channels, programmes };
}

export type ProgrammeFilterMatchMode = 'contains' | 'starts_with' | 'ends_with' | 'exact';

export const VALID_PROGRAMME_FILTER_MATCH_MODES = new Set<ProgrammeFilterMatchMode>([
  'contains',
  'starts_with',
  'ends_with',
  'exact',
]);

export function matchesProgrammeFilterText(
  value: string | null | undefined,
  needle: string,
  matchMode: ProgrammeFilterMatchMode = 'contains',
  caseSensitive = false,
): boolean {
  if (!value) return false;
  const trimmedNeedle = needle.trim();
  if (!trimmedNeedle) return false;

  const candidate = caseSensitive ? value.trim() : value.trim().toLowerCase();
  const target = caseSensitive ? trimmedNeedle : trimmedNeedle.toLowerCase();

  switch (matchMode) {
    case 'exact':
      return candidate === target;
    case 'starts_with':
      return candidate.startsWith(target);
    case 'ends_with':
      return candidate.endsWith(target);
    case 'contains':
    default:
      return candidate.includes(target);
  }
}

export function doesProgrammeMatchFilter(
  programme: { title: string; description: string | null },
  excludeText: string | null | undefined,
  matchMode: ProgrammeFilterMatchMode = 'contains',
  caseSensitive = false,
): boolean {
  const needle = typeof excludeText === 'string' ? excludeText.trim() : '';
  if (!needle) return false;
  return (
    matchesProgrammeFilterText(programme.title, needle, matchMode, caseSensitive) ||
    matchesProgrammeFilterText(programme.description, needle, matchMode, caseSensitive)
  );
}

export function filterProgrammesByExcludedText(
  programmes: ParsedProgrammeInput[],
  excludeText: string | null | undefined,
  options?: {
    matchMode?: ProgrammeFilterMatchMode;
    caseSensitive?: boolean;
  },
): { filtered: ParsedProgrammeInput[]; excludedCount: number } {
  const needle = typeof excludeText === 'string' ? excludeText.trim() : '';
  if (!needle) {
    return { filtered: programmes, excludedCount: 0 };
  }

  const matchMode = options?.matchMode ?? 'contains';
  const caseSensitive = options?.caseSensitive === true;

  const filtered: ParsedProgrammeInput[] = [];
  let excludedCount = 0;

  for (const prog of programmes) {
    if (doesProgrammeMatchFilter(prog, needle, matchMode, caseSensitive)) {
      excludedCount++;
    } else {
      filtered.push(prog);
    }
  }

  return { filtered, excludedCount };
}

export function parseProgrammeFilterInput(body: Record<string, unknown>): {
  programmeFilter: string | null;
  matchMode: ProgrammeFilterMatchMode;
  caseSensitive: boolean;
} {
  if (
    body?.programmeFilter !== undefined &&
    body?.programmeFilter !== null &&
    typeof body.programmeFilter !== 'string'
  ) {
    throw new Error('Programme filter must be a string.');
  }

  const rawFilter = typeof body?.programmeFilter === 'string' ? body.programmeFilter.trim() : '';
  if (rawFilter.length > 200) {
    throw new Error('Programme filter string cannot exceed 200 characters.');
  }

  let matchMode: ProgrammeFilterMatchMode = 'contains';
  if (
    body?.programmeFilterMatchMode !== undefined &&
    body?.programmeFilterMatchMode !== null &&
    body?.programmeFilterMatchMode !== ''
  ) {
    if (
      typeof body.programmeFilterMatchMode !== 'string' ||
      !VALID_PROGRAMME_FILTER_MATCH_MODES.has(
        body.programmeFilterMatchMode.trim() as ProgrammeFilterMatchMode,
      )
    ) {
      throw new Error(
        'Invalid match mode. Use contains, starts_with, ends_with, or exact.',
      );
    }
    matchMode = body.programmeFilterMatchMode.trim() as ProgrammeFilterMatchMode;
  }

  let caseSensitive = false;
  if (
    body?.programmeFilterCaseSensitive !== undefined &&
    body?.programmeFilterCaseSensitive !== null
  ) {
    if (typeof body.programmeFilterCaseSensitive !== 'boolean') {
      throw new Error('programmeFilterCaseSensitive must be a boolean.');
    }
    caseSensitive = body.programmeFilterCaseSensitive;
  }

  return {
    programmeFilter: rawFilter || null,
    matchMode,
    caseSensitive,
  };
}

export interface ExtractedXmltvChannel {
  xml_id: string;
  display_name: string;
  icon_url: string | null;
}

export function extractXmltvChannels(xmlText: string): ExtractedXmltvChannel[] {
  const parsed = parseXmltvContent(xmlText);
  const channelMap = new Map<string, ExtractedXmltvChannel>();

  for (const ch of parsed.channels) {
    const key = ch.xml_id.trim();
    if (!key || channelMap.has(key)) continue;
    channelMap.set(key, {
      xml_id: key,
      display_name: ch.display_name?.trim() || key,
      icon_url: sanitizeSafeUrl(ch.icon_url),
    });
  }

  for (const prog of parsed.programmes) {
    const key = prog.channel_xml_id.trim();
    if (!key || channelMap.has(key)) continue;
    channelMap.set(key, {
      xml_id: key,
      display_name: key,
      icon_url: null,
    });
  }

  const list = Array.from(channelMap.values());
  if (list.length === 0) {
    throw new Error('No <channel> entries were found in the uploaded XML file.');
  }
  return list;
}

function escapeXml(value: string): string {
  // Strip XML 1.0 illegal control characters first
  const cleaned = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface ExportChannelSpec {
  output_channel_id: string;
  output_display_name: string;
  output_icon_url: string | null;
  channel_url?: string | null;
}

export function generateXmltvString(
  channels: ExportChannelSpec[],
  programmes: Array<ProgrammeRow & { output_channel_id: string }>,
  generatorInfoName = 'EPG Studio',
): string {
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    `<tv generator-info-name="${escapeXml(generatorInfoName)}" date="${escapeXml(new Date().toISOString())}">`,
  );

  for (const ch of channels) {
    lines.push(`  <channel id="${escapeXml(ch.output_channel_id)}">`);
    lines.push(`    <display-name>${escapeXml(ch.output_display_name)}</display-name>`);
    if (ch.output_icon_url) {
      lines.push(`    <icon src="${escapeXml(ch.output_icon_url)}" />`);
    }
    if (ch.channel_url) {
      lines.push(`    <url>${escapeXml(ch.channel_url)}</url>`);
    }
    lines.push('  </channel>');
  }

  for (const p of programmes) {
    const langAttr = p.lang ? ` lang="${escapeXml(p.lang)}"` : '';
    lines.push(
      `  <programme start="${escapeXml(p.start_time)}" stop="${escapeXml(p.stop_time)}" channel="${escapeXml(p.output_channel_id)}">`,
    );
    lines.push(`    <title${langAttr}>${escapeXml(p.title)}</title>`);
    if (p.sub_title) {
      lines.push(`    <sub-title${langAttr}>${escapeXml(p.sub_title)}</sub-title>`);
    }
    if (p.description) {
      lines.push(`    <desc${langAttr}>${escapeXml(p.description)}</desc>`);
    }
    if (p.category) {
      for (const cat of p.category.split(',').map((c) => c.trim()).filter(Boolean)) {
        lines.push(`    <category>${escapeXml(cat)}</category>`);
      }
    }
    if (p.episode_num) {
      lines.push(`    <episode-num system="onscreen">${escapeXml(p.episode_num)}</episode-num>`);
    }
    if (p.icon_url) {
      lines.push(`    <icon src="${escapeXml(p.icon_url)}" />`);
    }
    if (p.rating) {
      lines.push('    <rating>');
      lines.push(`      <value>${escapeXml(p.rating)}</value>`);
      lines.push('    </rating>');
    }
    lines.push('  </programme>');
  }

  lines.push('</tv>');
  return lines.join('\n');
}

export type { ChannelRow };
