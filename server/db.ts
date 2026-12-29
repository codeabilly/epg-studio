import Database from 'better-sqlite3';
import { asc, count, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import fs from 'fs';
import path from 'path';
import * as schema from './schema';
import {
  channels as channelsTable,
  presetChannelSources as presetChannelSourcesTable,
  presets as presetsTable,
  programmes as programmesTable,
  sources as sourcesTable,
} from './schema';
import { generateUniquePresetSlug } from './utils/epg';

export type {
  ChannelRow,
  PresetChannelRow,
  PresetChannelSourceRow,
  PresetRow,
  ProgrammeRow,
  ProjectChannelPresetRow,
  ProjectChannelRow,
  ProjectRow,
  SourceRow,
} from './schema';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'epg.db');
const sqliteClient = new Database(dbPath);

export const db = drizzle(sqliteClient, { schema });

db.get(sql`PRAGMA journal_mode = WAL`);

const REQUIRED_TABLES = [
  'sources',
  'channels',
  'programmes',
  'presets',
  'preset_channels',
  'preset_channel_sources',
] as const;

function migrateLegacyPresetChannelsIfNeeded(): void {
  const tableExists = db.get<{ name: string }>(
    sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'preset_channels'`,
  );
  if (!tableExists) return;

  const columns = db.all<{ name: string }>(sql`PRAGMA table_info(preset_channels)`);
  const hasLegacyPrimary = columns.some((c) => c.name === 'primary_source_id');
  if (!hasLegacyPrimary) return;

  db.run(sql`PRAGMA foreign_keys = OFF`);
  try {
    db.transaction((tx) => {
      tx.run(sql`
        CREATE TABLE IF NOT EXISTS preset_channel_sources (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          preset_channel_id INTEGER NOT NULL REFERENCES preset_channels(id) ON DELETE CASCADE,
          source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
          channel_xml_id TEXT NOT NULL,
          priority INTEGER NOT NULL DEFAULT 0
        )
      `);
      tx.run(sql`
        CREATE INDEX IF NOT EXISTS idx_pcs_preset_channel
          ON preset_channel_sources(preset_channel_id, priority, id)
      `);

      const legacyRows = tx.all<{
        id: number;
        preset_id: number;
        output_channel_id: string;
        output_display_name: string;
        output_icon_url: string | null;
        primary_source_id: number | null;
        primary_channel_xml_id: string | null;
        fallback_source_id: number | null;
        fallback_channel_xml_id: string | null;
        is_selected: number;
        sort_order: number;
      }>(sql`
        SELECT id, preset_id, output_channel_id, output_display_name, output_icon_url,
               primary_source_id, primary_channel_xml_id,
               fallback_source_id, fallback_channel_xml_id,
               is_selected, sort_order
        FROM preset_channels
      `);

      const existingCount =
        tx.select({ cnt: count() }).from(presetChannelSourcesTable).get()?.cnt ?? 0;

      if (existingCount === 0) {
        for (const r of legacyRows) {
          let prio = 0;
          if (r.primary_source_id && r.primary_channel_xml_id) {
            tx.run(sql`
              INSERT INTO preset_channel_sources (preset_channel_id, source_id, channel_xml_id, priority)
              VALUES (${r.id}, ${r.primary_source_id}, ${r.primary_channel_xml_id}, ${prio++})
            `);
          }
          if (r.fallback_source_id && r.fallback_channel_xml_id) {
            tx.run(sql`
              INSERT INTO preset_channel_sources (preset_channel_id, source_id, channel_xml_id, priority)
              VALUES (${r.id}, ${r.fallback_source_id}, ${r.fallback_channel_xml_id}, ${prio++})
            `);
          }
        }
      }

      const migrationSteps = [
        sql`
          CREATE TABLE preset_channels_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            preset_id INTEGER NOT NULL REFERENCES presets(id) ON DELETE CASCADE,
            output_channel_id TEXT NOT NULL,
            output_display_name TEXT NOT NULL,
            output_icon_url TEXT,
            is_selected INTEGER NOT NULL DEFAULT 1,
            sort_order INTEGER NOT NULL DEFAULT 0
          )
        `,
        sql`
          INSERT INTO preset_channels_new (
            id, preset_id, output_channel_id, output_display_name, output_icon_url, is_selected, sort_order
          )
          SELECT id, preset_id, output_channel_id, output_display_name, output_icon_url, is_selected, sort_order
          FROM preset_channels
        `,
        sql`DROP TABLE preset_channels`,
        sql`ALTER TABLE preset_channels_new RENAME TO preset_channels`,
        sql`
          CREATE INDEX IF NOT EXISTS idx_preset_channels_preset
            ON preset_channels(preset_id, sort_order, id)
        `,
      ];

      for (const step of migrationSteps) {
        tx.run(step);
      }
    });
  } finally {
    db.run(sql`PRAGMA foreign_keys = ON`);
  }
}

function baselineExistingDatabaseForDrizzle(migrationsFolder: string): void {
  const existingTables = new Set(
    db
      .all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table'`)
      .map((row) => row.name),
  );

  const hasAllCoreTables = REQUIRED_TABLES.every((t) => existingTables.has(t));
  if (!hasAllCoreTables) return;

  db.run(sql`
    CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at numeric
    )
  `);

  const tracked = db.get<{ cnt: number }>(
    sql`SELECT COUNT(*) AS cnt FROM "__drizzle_migrations"`,
  );
  if ((tracked?.cnt ?? 0) > 0) return;

  const migrations = readMigrationFiles({ migrationsFolder });
  const initialMigration = migrations[0];
  if (!initialMigration) return;

  db.transaction((tx) => {
    tx.run(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_channels_source_xml_unique
        ON channels(source_id, xml_id)
    `);
    tx.run(sql`
      INSERT INTO "__drizzle_migrations" ("hash", "created_at")
      VALUES (${initialMigration.hash}, ${initialMigration.folderMillis})
    `);
  });
}

function backfillPresetSlugsIfNeeded(): void {
  const pending = db
    .select()
    .from(presetsTable)
    .where(sql`${presetsTable.slug} LIKE '__backfill__:%' OR ${presetsTable.slug} = ''`)
    .orderBy(asc(presetsTable.created_at), asc(presetsTable.id))
    .all();

  if (pending.length === 0) return;

  db.transaction((tx) => {
    for (const row of pending) {
      const slug = generateUniquePresetSlug(tx, row.name, row.id);
      tx.update(presetsTable)
        .set({ slug })
        .where(eq(presetsTable.id, row.id))
        .run();
    }
  });
}

function ensureWebhookTokensTable(): void {
  db.run(sql`
    CREATE TABLE IF NOT EXISTS webhook_tokens (
      user_id TEXT PRIMARY KEY NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      token_prefix TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_used_at TEXT
    )
  `);
  db.run(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_webhook_tokens_hash_unique
      ON webhook_tokens(token_hash)
  `);
}

export function initDatabase(): void {
  migrateLegacyPresetChannelsIfNeeded();

  const migrationsFolder = path.resolve(process.cwd(), 'drizzle');
  baselineExistingDatabaseForDrizzle(migrationsFolder);
  db.run(sql`PRAGMA foreign_keys = OFF`);
  try {
    migrate(db, { migrationsFolder });
  } finally {
    db.run(sql`PRAGMA foreign_keys = ON`);
  }

  backfillPresetSlugsIfNeeded();
  ensureWebhookTokensTable();
}

export interface ParsedChannelInput {
  xml_id: string;
  display_name: string;
  icon_url: string | null;
  channel_url: string | null;
}

export interface ParsedProgrammeInput {
  channel_xml_id: string;
  start_time: string;
  stop_time: string;
  start_iso: string | null;
  stop_iso: string | null;
  title: string;
  sub_title: string | null;
  description: string | null;
  category: string | null;
  episode_num: string | null;
  icon_url: string | null;
  rating: string | null;
  lang: string | null;
}

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function writeSourceDataInTx(
  tx: DbTransaction,
  sourceId: string,
  channelsList: ParsedChannelInput[],
  programmesList: ParsedProgrammeInput[],
): { channelCount: number; programmeCount: number } {
  const programmeCountsByChannel = new Map<string, number>();
  for (const prog of programmesList) {
    programmeCountsByChannel.set(
      prog.channel_xml_id,
      (programmeCountsByChannel.get(prog.channel_xml_id) ?? 0) + 1,
    );
  }

  const channelMap = new Map<string, ParsedChannelInput>();
  for (const ch of channelsList) {
    if (!channelMap.has(ch.xml_id)) {
      channelMap.set(ch.xml_id, ch);
    }
  }
  for (const prog of programmesList) {
    if (!channelMap.has(prog.channel_xml_id)) {
      channelMap.set(prog.channel_xml_id, {
        xml_id: prog.channel_xml_id,
        display_name: prog.channel_xml_id,
        icon_url: null,
        channel_url: null,
      });
    }
  }

  const finalChannels = Array.from(channelMap.values());

  tx.delete(programmesTable).where(eq(programmesTable.source_id, sourceId)).run();
  tx.delete(channelsTable).where(eq(channelsTable.source_id, sourceId)).run();

    // Chunk inserts to stay well below SQLite's bind-parameter limit
    const CHANNEL_CHUNK_SIZE = 100;
    for (let i = 0; i < finalChannels.length; i += CHANNEL_CHUNK_SIZE) {
      const chunk = finalChannels.slice(i, i + CHANNEL_CHUNK_SIZE);
      tx.insert(channelsTable)
        .values(
          chunk.map((ch) => ({
            source_id: sourceId,
            xml_id: ch.xml_id,
            display_name: ch.display_name,
            icon_url: ch.icon_url,
            channel_url: ch.channel_url,
            programme_count: programmeCountsByChannel.get(ch.xml_id) ?? 0,
          })),
        )
        .run();
    }

    const PROGRAMME_CHUNK_SIZE = 60;
    for (let i = 0; i < programmesList.length; i += PROGRAMME_CHUNK_SIZE) {
      const chunk = programmesList.slice(i, i + PROGRAMME_CHUNK_SIZE);
      tx.insert(programmesTable)
        .values(
          chunk.map((p) => ({
            source_id: sourceId,
            channel_xml_id: p.channel_xml_id,
            start_time: p.start_time,
            stop_time: p.stop_time,
            start_iso: p.start_iso,
            stop_iso: p.stop_iso,
            title: p.title,
            sub_title: p.sub_title,
            description: p.description,
            category: p.category,
            episode_num: p.episode_num,
            icon_url: p.icon_url,
            rating: p.rating,
            lang: p.lang,
          })),
        )
        .run();
    }

  const now = new Date().toISOString();
  tx.update(sourcesTable)
    .set({
      status: 'ready',
      error_message: null,
      last_fetched_at: now,
      channel_count: finalChannels.length,
      programme_count: programmesList.length,
    })
    .where(eq(sourcesTable.id, sourceId))
    .run();

  return {
    channelCount: finalChannels.length,
    programmeCount: programmesList.length,
  };
}

export function replaceSourceData(
  sourceId: string,
  channelsList: ParsedChannelInput[],
  programmesList: ParsedProgrammeInput[],
): { channelCount: number; programmeCount: number } {
  return db.transaction((tx) => writeSourceDataInTx(tx, sourceId, channelsList, programmesList));
}
