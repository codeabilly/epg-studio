CREATE TABLE `channels` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_id` integer NOT NULL,
	`xml_id` text NOT NULL,
	`display_name` text NOT NULL,
	`icon_url` text,
	`channel_url` text,
	`programme_count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_channels_source_xml_unique` ON `channels` (`source_id`,`xml_id`);--> statement-breakpoint
CREATE INDEX `idx_channels_source` ON `channels` (`source_id`,`display_name`);--> statement-breakpoint
CREATE TABLE `preset_channel_sources` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`preset_channel_id` integer NOT NULL,
	`source_id` integer NOT NULL,
	`channel_xml_id` text NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`preset_channel_id`) REFERENCES `preset_channels`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_pcs_preset_channel` ON `preset_channel_sources` (`preset_channel_id`,`priority`,`id`);--> statement-breakpoint
CREATE TABLE `preset_channels` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`preset_id` integer NOT NULL,
	`output_channel_id` text NOT NULL,
	`output_display_name` text NOT NULL,
	`output_icon_url` text,
	`is_selected` integer DEFAULT 1 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`preset_id`) REFERENCES `presets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_preset_channels_preset` ON `preset_channels` (`preset_id`,`sort_order`,`id`);--> statement-breakpoint
CREATE TABLE `presets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `programmes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_id` integer NOT NULL,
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
);
--> statement-breakpoint
CREATE INDEX `idx_programmes_source_channel` ON `programmes` (`source_id`,`channel_xml_id`,`start_iso`);--> statement-breakpoint
CREATE TABLE `sources` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`last_fetched_at` text,
	`status` text DEFAULT 'ready' NOT NULL,
	`error_message` text,
	`channel_count` integer DEFAULT 0 NOT NULL,
	`programme_count` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
