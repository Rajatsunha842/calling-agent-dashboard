CREATE TABLE `agents` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`prompt` text,
	`first_message` text,
	`voice_id` text,
	`language` text,
	`llm` text,
	`tags` text,
	`archived` integer DEFAULT false NOT NULL,
	`updated_at` integer,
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
	`agent_name` text,
	`phone` text,
	`direction` text,
	`started_at` integer NOT NULL,
	`duration_secs` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`call_result` text,
	`outcome` text NOT NULL,
	`termination_reason` text,
	`call_successful` text,
	`message_count` integer DEFAULT 0 NOT NULL,
	`lead_status` text,
	`credits` real DEFAULT 0 NOT NULL,
	`llm_credits` real,
	`call_credits` real,
	`summary` text,
	`summary_title` text,
	`data_collection` text,
	`evaluation` text,
	`transcript` text,
	`has_audio` integer DEFAULT false NOT NULL,
	`detail_fetched_at` integer,
	`synced_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `calls_started_at_idx` ON `calls` (`started_at`);--> statement-breakpoint
CREATE INDEX `calls_agent_idx` ON `calls` (`agent_id`);--> statement-breakpoint
CREATE INDEX `calls_phone_idx` ON `calls` (`phone`);--> statement-breakpoint
CREATE INDEX `calls_outcome_idx` ON `calls` (`outcome`);--> statement-breakpoint
CREATE TABLE `follow_ups` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` integer,
	`lead_id` text,
	`name` text,
	`email` text,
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
	`callback_text` text,
	`removed_from_sheet_at` integer,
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
CREATE TABLE `payments` (
	`row_key` text PRIMARY KEY NOT NULL,
	`created` integer,
	`link_id` text,
	`phone` text,
	`amount_rs` real,
	`status` text,
	`paid_at` integer,
	`gateway` text,
	`extra` text,
	`sheet_row` integer,
	`synced_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sheet_calls` (
	`row_key` text PRIMARY KEY NOT NULL,
	`date_time` integer,
	`lead_id` text,
	`phone` text,
	`duration_sec` integer,
	`result` text,
	`lead_status` text,
	`callback_text` text,
	`do_not_call` text,
	`summary` text,
	`conversation_id` text,
	`link_sent` text,
	`payment_status` text,
	`fields` text,
	`sheet_row` integer,
	`synced_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sheet_calls_date_idx` ON `sheet_calls` (`date_time`);--> statement-breakpoint
CREATE INDEX `sheet_calls_conv_idx` ON `sheet_calls` (`conversation_id`);--> statement-breakpoint
CREATE TABLE `sheet_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text,
	`description` text,
	`synced_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `subscription` (
	`id` integer PRIMARY KEY NOT NULL,
	`tier` text,
	`status` text,
	`credits_used` integer,
	`credits_limit` integer,
	`resets_at` integer,
	`billing_period` text,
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
	`category` text,
	`description` text,
	`language` text,
	`accent` text,
	`labels` text,
	`preview_url` text,
	`favourite` integer DEFAULT false NOT NULL,
	`synced_at` integer NOT NULL
);
