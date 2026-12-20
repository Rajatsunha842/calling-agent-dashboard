CREATE TABLE `agent_drafts` (
	`agent_id` text PRIMARY KEY NOT NULL,
	`changes` text NOT NULL,
	`base` text NOT NULL,
	`origin` text DEFAULT 'edit' NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_versions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`agent_id` text NOT NULL,
	`published_at` integer NOT NULL,
	`origin` text NOT NULL,
	`before` text NOT NULL,
	`after` text NOT NULL,
	`changed_fields` text NOT NULL,
	`sent_to_elevenlabs` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_versions_agent_idx` ON `agent_versions` (`agent_id`);