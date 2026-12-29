import crypto from 'crypto';
import { and, asc, eq } from 'drizzle-orm';
import type { H3Event } from 'h3';
import { getHeader } from 'h3';
import { db, replaceSourceData, type SourceRow } from '../db';
import { fetchEpgXmlFromUrl } from '../fetcher';
import { buildSampleFeedA, buildSampleFeedB } from '../sampleData';
import { sources as sourcesTable, webhookTokens as webhookTokensTable } from '../schema';
import { filterProgrammesByExcludedText, parseXmltvContent } from '../xmltv';

const activeUserRefreshes = new Set<string>();

export const WEBHOOK_TOKEN_PREFIX = 'epg_';
export const WEBHOOK_REFRESH_PATH = '/api/sources/refresh-all';

export function hashWebhookToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function verifyWebhookTokenHash(rawToken: string, storedHashHex: string): boolean {
  const computedHex = hashWebhookToken(rawToken);
  const a = Buffer.from(computedHex, 'hex');
  const b = Buffer.from(storedHashHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function generateWebhookToken(): {
  token: string;
  tokenHash: string;
  tokenPrefix: string;
} {
  const randomPart = crypto.randomBytes(32).toString('base64url');
  const token = `${WEBHOOK_TOKEN_PREFIX}${randomPart}`;
  const tokenHash = hashWebhookToken(token);
  const tokenPrefix = token.slice(0, 12);
  return { token, tokenHash, tokenPrefix };
}

export function extractWebhookToken(event: H3Event): string | null {
  const authHeader = getHeader(event, 'authorization')?.trim();
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    return token.length > 0 ? token : null;
  }

  const customHeader = getHeader(event, 'x-webhook-token')?.trim();
  if (customHeader) {
    return customHeader;
  }

  return null;
}

export function resolveUserIdFromWebhookToken(rawToken: string): string | null {
  const tokenHash = hashWebhookToken(rawToken);
  const row = db
    .select()
    .from(webhookTokensTable)
    .where(eq(webhookTokensTable.token_hash, tokenHash))
    .get();

  if (!row) return null;
  if (!verifyWebhookTokenHash(rawToken, row.token_hash)) return null;

  db.update(webhookTokensTable)
    .set({ last_used_at: new Date().toISOString() })
    .where(eq(webhookTokensTable.user_id, row.user_id))
    .run();

  return row.user_id;
}

export interface RefreshSourceOutcome {
  ok: boolean;
  source?: SourceRow;
  excludedProgrammesCount?: number;
  error?: string;
}

export async function refreshSingleSource(existing: SourceRow): Promise<RefreshSourceOutcome> {
  if (!existing.user_id) {
    return { ok: false, error: 'Source has no associated user.' };
  }
  if (existing.url.startsWith('manual://')) {
    return { ok: false, error: 'Uploaded XML sources have no remote URL to refresh.' };
  }

  db.update(sourcesTable)
    .set({ status: 'fetching', error_message: null })
    .where(and(eq(sourcesTable.id, existing.id), eq(sourcesTable.user_id, existing.user_id)))
    .run();

  try {
    let xmlText: string;
    if (existing.url === 'https://feeds.example.org/eurobroadcast-core.xml') {
      xmlText = buildSampleFeedA();
    } else if (existing.url === 'https://feeds.example.org/cinema-sports.xml.gz') {
      xmlText = buildSampleFeedB();
    } else {
      xmlText = await fetchEpgXmlFromUrl(existing.url);
    }

    const { channels, programmes } = parseXmltvContent(xmlText);
    const { filtered, excludedCount } = filterProgrammesByExcludedText(
      programmes,
      existing.programme_filter,
      {
        matchMode: existing.programme_filter_match_mode,
        caseSensitive: existing.programme_filter_case_sensitive,
      },
    );
    replaceSourceData(existing.id, channels, filtered);

    const updated = db
      .select()
      .from(sourcesTable)
      .where(and(eq(sourcesTable.id, existing.id), eq(sourcesTable.user_id, existing.user_id)))
      .get();

    return {
      ok: true,
      source: updated,
      excludedProgrammesCount: excludedCount,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Refresh failed.';
    db.update(sourcesTable)
      .set({ status: 'error', error_message: message })
      .where(and(eq(sourcesTable.id, existing.id), eq(sourcesTable.user_id, existing.user_id)))
      .run();
    return { ok: false, error: message };
  }
}

export interface RefreshAllUserSourcesResultItem {
  id: string;
  name: string;
  status: 'refreshed' | 'skipped' | 'error';
  channelCount?: number;
  programmeCount?: number;
  excludedProgrammesCount?: number;
  error?: string;
}

export interface RefreshAllUserSourcesSummary {
  totalSources: number;
  refreshableCount: number;
  skippedManualCount: number;
  refreshedCount: number;
  failedCount: number;
  results: RefreshAllUserSourcesResultItem[];
}

export async function refreshAllSourcesForUser(
  userId: string,
): Promise<
  | { alreadyRunning: true }
  | { alreadyRunning: false; summary: RefreshAllUserSourcesSummary }
> {
  if (activeUserRefreshes.has(userId)) {
    return { alreadyRunning: true };
  }

  activeUserRefreshes.add(userId);
  try {
    const userSources = db
      .select()
      .from(sourcesTable)
      .where(eq(sourcesTable.user_id, userId))
      .orderBy(asc(sourcesTable.created_at), asc(sourcesTable.id))
      .all();

    let refreshableCount = 0;
    let skippedManualCount = 0;
    let refreshedCount = 0;
    let failedCount = 0;
    const results: RefreshAllUserSourcesResultItem[] = [];

    for (const source of userSources) {
      if (source.url.startsWith('manual://')) {
        skippedManualCount++;
        results.push({
          id: source.id,
          name: source.name,
          status: 'skipped',
        });
        continue;
      }

      refreshableCount++;
      const outcome = await refreshSingleSource(source);
      if (outcome.ok && outcome.source) {
        refreshedCount++;
        results.push({
          id: source.id,
          name: source.name,
          status: 'refreshed',
          channelCount: outcome.source.channel_count,
          programmeCount: outcome.source.programme_count,
          excludedProgrammesCount: outcome.excludedProgrammesCount ?? 0,
        });
      } else {
        failedCount++;
        results.push({
          id: source.id,
          name: source.name,
          status: 'error',
          error: outcome.error ?? 'Refresh failed.',
        });
      }
    }

    return {
      alreadyRunning: false,
      summary: {
        totalSources: userSources.length,
        refreshableCount,
        skippedManualCount,
        refreshedCount,
        failedCount,
        results,
      },
    };
  } finally {
    activeUserRefreshes.delete(userId);
  }
}
