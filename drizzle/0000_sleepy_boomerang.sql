CREATE TABLE `agents` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`prompt` text,
	`first_message` text,
	`voice_id` text,
	`language` text,
	`raw` text,
	`synced_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `app_config` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text
);
--> statement-breakpoint
CREATE TABLE `call_answers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`serial` integer,
	`date` integer,
	`name` text,
	`email` text,
	`phone` text,
	`status` text,
	`answers` text,
	`note` text,
	`recording_link` text,
	`synced_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `calls` (
	`conversation_id` text PRIMARY KEY NOT NULL,
	`agent_id` text,
	`lead_id` text,
	`phone` text,
	`started_at` integer NOT NULL,
	`duration_secs` integer DEFAULT 0 NOT NULL,
	`outcome` text NOT NULL,
	`completed` integer DEFAULT false NOT NULL,
	`lead_status` text,
	`credits` real DEFAULT 0 NOT NULL,
	`summary` text,
	`data_collection` text,
	`transcript` text,
	`has_audio` integer DEFAULT false NOT NULL,
	`synced_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `calls_started_at_idx` ON `calls` (`started_at`);--> statement-breakpoint
CREATE INDEX `calls_agent_idx` ON `calls` (`agent_id`);--> statement-breakpoint
CREATE INDEX `calls_lead_idx` ON `calls` (`lead_id`);--> statement-breakpoint
CREATE TABLE `follow_ups` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` integer,
	`lead_id` text,
	`phone` text,
	`question` text,
	`type` text,
	`status` text,
	`answered_by` text,
	`answer` text,
	`synced_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `leads` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`lead_id` text NOT NULL,
	`name` text,
	`phone` text,
	`email` text,
	`webinar_minutes` integer,
	`consent` text,
	`status` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_call_time` integer,
	`lead_status` text,
	`last_call` integer,
	`conversation_id` text,
	`summary` text,
	`link_sent` text,
	`payment_status` text,
	`callback_time` integer,
	`sheet_row` integer,
	`extra` text,
	`first_seen_at` integer NOT NULL,
	`synced_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `leads_lead_id_unique` ON `leads` (`lead_id`);--> statement-breakpoint
CREATE INDEX `leads_status_idx` ON `leads` (`status`);--> statement-breakpoint
CREATE INDEX `leads_lead_status_idx` ON `leads` (`lead_status`);--> statement-breakpoint
CREATE INDEX `leads_phone_idx` ON `leads` (`phone`);--> statement-breakpoint
CREATE TABLE `sheet_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text,
	`synced_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`ok` integer DEFAULT false NOT NULL,
	`message` text
);
--> statement-breakpoint
CREATE TABLE `voices` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`language` text,
	`accent` text,
	`labels` text,
	`preview_url` text,
	`favourite` integer DEFAULT false NOT NULL,
	`synced_at` integer NOT NULL
);
