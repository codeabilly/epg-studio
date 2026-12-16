PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TEMP TABLE `__uuid_map_sources` AS
SELECT `id` AS `old_id`,
  lower(
    hex(randomblob(4)) || '-' ||
    hex(randomblob(2)) || '-4' ||
    substr(hex(randomblob(2)), 2) || '-' ||
    substr('89ab', 1 + (abs(random()) % 4), 1) ||
    substr(hex(randomblob(2)), 2) || '-' ||
    hex(randomblob(6))
  ) AS `new_id`
FROM `sources`;--> statement-breakpoint
CREATE TEMP TABLE `__uuid_map_presets` AS
SELECT `id` AS `old_id`,
  lower(
    hex(randomblob(4)) || '-' ||
    hex(randomblob(2)) || '-4' ||
    substr(hex(randomblob(2)), 2) || '-' ||
    substr('89ab', 1 + (abs(random()) % 4), 1) ||
    substr(hex(randomblob(2)), 2) || '-' ||
    hex(randomblob(6))
  ) AS `new_id`
FROM `presets`;--> statement-breakpoint
CREATE TEMP TABLE `__uuid_map_preset_channels` AS
SELECT `id` AS `old_id`,
  lower(
    hex(randomblob(4)) || '-' ||
    hex(randomblob(2)) || '-4' ||
    substr(hex(randomblob(2)), 2) || '-' ||
    substr('89ab', 1 + (abs(random()) % 4), 1) ||
    substr(hex(randomblob(2)), 2) || '-' ||
    hex(randomblob(6))
  ) AS `new_id`
FROM `preset_channels`;--> statement-breakpoint
CREATE TABLE `__new_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`last_fetched_at` text,
	`status` text DEFAULT 'ready' NOT NULL,
	`error_message` text,
	`channel_count` integer DEFAULT 0 NOT NULL,
	`programme_count` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);--> statement-breakpoint
INSERT INTO `__new_sources`("id", "name", "url", "last_fetched_at", "status", "error_message", "channel_count", "programme_count", "created_at")
SELECT m.`new_id`, s.`name`, s.`url`, s.`last_fetched_at`, s.`status`, s.`error_message`, s.`channel_count`, s.`programme_count`, s.`created_at`
FROM `sources` s
INNER JOIN `__uuid_map_sources` m ON m.`old_id` = s.`id`;--> statement-breakpoint
CREATE TABLE `__new_presets` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);--> statement-breakpoint
INSERT INTO `__new_presets`("id", "name", "description", "created_at", "updated_at")
SELECT m.`new_id`, p.`name`, p.`description`, p.`created_at`, p.`updated_at`
FROM `presets` p
INNER JOIN `__uuid_map_presets` m ON m.`old_id` = p.`id`;--> statement-breakpoint
CREATE TABLE `__new_channels` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`xml_id` text NOT NULL,
	`display_name` text NOT NULL,
	`icon_url` text,
	`channel_url` text,
	`programme_count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
INSERT INTO `__new_channels`("id", "source_id", "xml_id", "display_name", "icon_url", "channel_url", "programme_count")
SELECT
  lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
  sm.`new_id`, c.`xml_id`, c.`display_name`, c.`icon_url`, c.`channel_url`, c.`programme_count`
FROM `channels` c
INNER JOIN `__uuid_map_sources` sm ON sm.`old_id` = c.`source_id`;--> statement-breakpoint
CREATE TABLE `__new_programmes` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`channel_xml_id` text NOT NULL,
	`start_time` text NOT NULL,
	`stop_time` text NOT NULL,
	`start_iso` text,
	`stop_iso` text,
	`title` text NOT NULL,
	`sub_title` text,
	`description` text,
	`category` text,
	`episode_num` text,
	`icon_url` text,
	`rating` text,
	`lang` text,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
INSERT INTO `__new_programmes`("id", "source_id", "channel_xml_id", "start_time", "stop_time", "start_iso", "stop_iso", "title", "sub_title", "description", "category", "episode_num", "icon_url", "rating", "lang")
SELECT
  lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
  sm.`new_id`, p.`channel_xml_id`, p.`start_time`, p.`stop_time`, p.`start_iso`, p.`stop_iso`, p.`title`, p.`sub_title`, p.`description`, p.`category`, p.`episode_num`, p.`icon_url`, p.`rating`, p.`lang`
FROM `programmes` p
INNER JOIN `__uuid_map_sources` sm ON sm.`old_id` = p.`source_id`;--> statement-breakpoint
CREATE TABLE `__new_preset_channels` (
	`id` text PRIMARY KEY NOT NULL,
	`preset_id` text NOT NULL,
	`output_channel_id` text NOT NULL,
	`output_display_name` text NOT NULL,
	`output_icon_url` text,
	`is_selected` integer DEFAULT 1 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`preset_id`) REFERENCES `presets`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
INSERT INTO `__new_preset_channels`("id", "preset_id", "output_channel_id", "output_display_name", "output_icon_url", "is_selected", "sort_order")
SELECT pcm.`new_id`, pm.`new_id`, pc.`output_channel_id`, pc.`output_display_name`, pc.`output_icon_url`, pc.`is_selected`, pc.`sort_order`
FROM `preset_channels` pc
INNER JOIN `__uuid_map_preset_channels` pcm ON pcm.`old_id` = pc.`id`
INNER JOIN `__uuid_map_presets` pm ON pm.`old_id` = pc.`preset_id`;--> statement-breakpoint
CREATE TABLE `__new_preset_channel_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`preset_channel_id` text NOT NULL,
	`source_id` text NOT NULL,
	`channel_xml_id` text NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`preset_channel_id`) REFERENCES `preset_channels`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
INSERT INTO `__new_preset_channel_sources`("id", "preset_channel_id", "source_id", "channel_xml_id", "priority")
SELECT
  lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
  pcm.`new_id`, sm.`new_id`, pcs.`channel_xml_id`, pcs.`priority`
FROM `preset_channel_sources` pcs
INNER JOIN `__uuid_map_preset_channels` pcm ON pcm.`old_id` = pcs.`preset_channel_id`
INNER JOIN `__uuid_map_sources` sm ON sm.`old_id` = pcs.`source_id`;--> statement-breakpoint
DROP TABLE `preset_channel_sources`;--> statement-breakpoint
DROP TABLE `preset_channels`;--> statement-breakpoint
DROP TABLE `channels`;--> statement-breakpoint
DROP TABLE `programmes`;--> statement-breakpoint
DROP TABLE `presets`;--> statement-breakpoint
DROP TABLE `sources`;--> statement-breakpoint
ALTER TABLE `__new_sources` RENAME TO `sources`;--> statement-breakpoint
ALTER TABLE `__new_presets` RENAME TO `presets`;--> statement-breakpoint
ALTER TABLE `__new_channels` RENAME TO `channels`;--> statement-breakpoint
ALTER TABLE `__new_programmes` RENAME TO `programmes`;--> statement-breakpoint
ALTER TABLE `__new_preset_channels` RENAME TO `preset_channels`;--> statement-breakpoint
ALTER TABLE `__new_preset_channel_sources` RENAME TO `preset_channel_sources`;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_channels_source_xml_unique` ON `channels` (`source_id`,`xml_id`);--> statement-breakpoint
CREATE INDEX `idx_channels_source` ON `channels` (`source_id`,`display_name`);--> statement-breakpoint
CREATE INDEX `idx_programmes_source_channel` ON `programmes` (`source_id`,`channel_xml_id`,`start_iso`);--> statement-breakpoint
CREATE INDEX `idx_preset_channels_preset` ON `preset_channels` (`preset_id`,`sort_order`,`id`);--> statement-breakpoint
CREATE INDEX `idx_pcs_preset_channel` ON `preset_channel_sources` (`preset_channel_id`,`priority`,`id`);--> statement-breakpoint
DROP TABLE `__uuid_map_preset_channels`;--> statement-breakpoint
DROP TABLE `__uuid_map_presets`;--> statement-breakpoint
DROP TABLE `__uuid_map_sources`;--> statement-breakpoint
PRAGMA foreign_keys=ON;