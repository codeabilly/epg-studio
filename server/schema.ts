import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const uuidPrimaryKey = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).default(false).notNull(),
  image: text('image'),
  username: text('username').unique(),
  displayUsername: text('display_username'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .$onUpdate(() => new Date())
    .notNull(),
});

export const session = sqliteTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (table) => [index('idx_session_user_id').on(table.userId)],
);

export const account = sqliteTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
    scope: text('scope'),
    password: text('password'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index('idx_account_user_id').on(table.userId)],
);

export const verification = sqliteTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index('idx_verification_identifier').on(table.identifier)],
);

export const sources = sqliteTable(
  'sources',
  {
    id: uuidPrimaryKey(),
    user_id: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    url: text('url').notNull(),
    programme_filter: text('programme_filter'),
    programme_filter_match_mode: text('programme_filter_match_mode')
      .$type<'contains' | 'starts_with' | 'ends_with' | 'exact'>()
      .notNull()
      .default('contains'),
    programme_filter_case_sensitive: integer('programme_filter_case_sensitive', {
      mode: 'boolean',
    })
      .notNull()
      .default(false),
    last_fetched_at: text('last_fetched_at'),
    status: text('status').$type<'ready' | 'fetching' | 'error'>().notNull().default('ready'),
    error_message: text('error_message'),
    channel_count: integer('channel_count').notNull().default(0),
    programme_count: integer('programme_count').notNull().default(0),
    created_at: text('created_at').notNull(),
  },
  (table) => [index('idx_sources_user').on(table.user_id, table.created_at)],
);

export const channels = sqliteTable(
  'channels',
  {
    id: uuidPrimaryKey(),
    source_id: text('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    xml_id: text('xml_id').notNull(),
    display_name: text('display_name').notNull(),
    icon_url: text('icon_url'),
    channel_url: text('channel_url'),
    programme_count: integer('programme_count').notNull().default(0),
  },
  (table) => [
    uniqueIndex('idx_channels_source_xml_unique').on(table.source_id, table.xml_id),
    index('idx_channels_source').on(table.source_id, table.display_name),
  ],
);

export const programmes = sqliteTable(
  'programmes',
  {
    id: uuidPrimaryKey(),
    source_id: text('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    channel_xml_id: text('channel_xml_id').notNull(),
    start_time: text('start_time').notNull(),
    stop_time: text('stop_time').notNull(),
    start_iso: text('start_iso'),
    stop_iso: text('stop_iso'),
    title: text('title').notNull(),
    sub_title: text('sub_title'),
    description: text('description'),
    category: text('category'),
    episode_num: text('episode_num'),
    icon_url: text('icon_url'),
    rating: text('rating'),
    lang: text('lang'),
  },
  (table) => [
    index('idx_programmes_source_channel').on(table.source_id, table.channel_xml_id, table.start_iso),
  ],
);

export const presets = sqliteTable(
  'presets',
  {
    id: uuidPrimaryKey(),
    user_id: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    description: text('description'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_presets_slug_unique').on(table.slug),
    index('idx_presets_user').on(table.user_id, table.updated_at),
  ],
);

export const presetChannels = sqliteTable(
  'preset_channels',
  {
    id: uuidPrimaryKey(),
    preset_id: text('preset_id')
      .notNull()
      .references(() => presets.id, { onDelete: 'cascade' }),
    output_channel_id: text('output_channel_id').notNull(),
    output_display_name: text('output_display_name').notNull(),
    output_icon_url: text('output_icon_url'),
    is_selected: integer('is_selected').notNull().default(1),
    sort_order: integer('sort_order').notNull().default(0),
  },
  (table) => [
    index('idx_preset_channels_preset').on(table.preset_id, table.sort_order, table.id),
  ],
);

export const presetChannelSources = sqliteTable(
  'preset_channel_sources',
  {
    id: uuidPrimaryKey(),
    preset_channel_id: text('preset_channel_id')
      .notNull()
      .references(() => presetChannels.id, { onDelete: 'cascade' }),
    source_id: text('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    channel_xml_id: text('channel_xml_id').notNull(),
    priority: integer('priority').notNull().default(0),
  },
  (table) => [
    index('idx_pcs_preset_channel').on(table.preset_channel_id, table.priority, table.id),
  ],
);

export const projectChannels = sqliteTable(
  'project_channels',
  {
    id: uuidPrimaryKey(),
    project_id: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    output_channel_id: text('output_channel_id').notNull(),
    output_display_name: text('output_display_name').notNull(),
    output_icon_url: text('output_icon_url'),
    is_selected: integer('is_selected').notNull().default(1),
    sort_order: integer('sort_order').notNull().default(0),
  },
  (table) => [
    index('idx_project_channels_project').on(table.project_id, table.sort_order, table.id),
  ],
);

export const projectChannelPresets = sqliteTable(
  'project_channel_presets',
  {
    id: uuidPrimaryKey(),
    project_channel_id: text('project_channel_id')
      .notNull()
      .references(() => projectChannels.id, { onDelete: 'cascade' }),
    preset_channel_id: text('preset_channel_id')
      .notNull()
      .references(() => presetChannels.id, { onDelete: 'cascade' }),
    priority: integer('priority').notNull().default(0),
  },
  (table) => [
    index('idx_pcp_project_channel').on(table.project_channel_id, table.priority, table.id),
  ],
);

export const projects = sqliteTable(
  'projects',
  {
    id: uuidPrimaryKey(),
    user_id: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    description: text('description'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_projects_slug_unique').on(table.slug),
    index('idx_projects_user').on(table.user_id, table.updated_at),
  ],
);

export const webhookTokens = sqliteTable(
  'webhook_tokens',
  {
    user_id: text('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    token_hash: text('token_hash').notNull(),
    token_prefix: text('token_prefix').notNull(),
    created_at: text('created_at').notNull(),
    last_used_at: text('last_used_at'),
  },
  (table) => [uniqueIndex('idx_webhook_tokens_hash_unique').on(table.token_hash)],
);

export type UserRow = typeof user.$inferSelect;
export type SourceRow = typeof sources.$inferSelect;
export type ChannelRow = typeof channels.$inferSelect;
export type ProgrammeRow = typeof programmes.$inferSelect;
export type PresetRow = typeof presets.$inferSelect;
export type PresetChannelRow = typeof presetChannels.$inferSelect;
export type PresetChannelSourceRow = typeof presetChannelSources.$inferSelect;
export type ProjectRow = typeof projects.$inferSelect;
export type ProjectChannelRow = typeof projectChannels.$inferSelect;
export type ProjectChannelPresetRow = typeof projectChannelPresets.$inferSelect;
export type WebhookTokenRow = typeof webhookTokens.$inferSelect;
