CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_projects_slug_unique` ON `projects` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_projects_user` ON `projects` (`user_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `project_channels` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`output_channel_id` text NOT NULL,
	`output_display_name` text NOT NULL,
	`output_icon_url` text,
	`is_selected` integer DEFAULT 1 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX `idx_project_channels_project` ON `project_channels` (`project_id`,`sort_order`,`id`);--> statement-breakpoint
CREATE TABLE `project_channel_presets` (
	`id` text PRIMARY KEY NOT NULL,
	`project_channel_id` text NOT NULL,
	`preset_channel_id` text NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`project_channel_id`) REFERENCES `project_channels`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`preset_channel_id`) REFERENCES `preset_channels`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX `idx_pcp_project_channel` ON `project_channel_presets` (`project_channel_id`,`priority`,`id`);
