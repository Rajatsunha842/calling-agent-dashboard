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
ALTER TABLE `follow_ups` ADD `name` text;--> statement-breakpoint
ALTER TABLE `follow_ups` ADD `email` text;--> statement-breakpoint
ALTER TABLE `leads` ADD `callback_text` text;--> statement-breakpoint
ALTER TABLE `leads` ADD `removed_from_sheet_at` integer;--> statement-breakpoint
ALTER TABLE `sheet_settings` ADD `description` text;