CREATE TABLE `team_leads` (
	`lead_id` text PRIMARY KEY NOT NULL,
	`my_call` text,
	`rating` text,
	`notes` text,
	`call_again_at` integer,
	`updated_at` integer NOT NULL
);
