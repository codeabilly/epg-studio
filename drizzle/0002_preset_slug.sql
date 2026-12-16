PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_presets` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);--> statement-breakpoint
INSERT INTO `__new_presets`("id", "name", "slug", "description", "created_at", "updated_at")
SELECT `id`, `name`, '__backfill__:' || `id`, `description`, `created_at`, `updated_at`
FROM `presets`;--> statement-breakpoint
DROP TABLE `presets`;--> statement-breakpoint
ALTER TABLE `__new_presets` RENAME TO `presets`;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_presets_slug_unique` ON `presets` (`slug`);--> statement-breakpoint
PRAGMA foreign_keys=ON;