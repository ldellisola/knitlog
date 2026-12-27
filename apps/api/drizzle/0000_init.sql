CREATE TABLE `patterns` (
	`id` text NOT NULL,
	`version` integer NOT NULL,
	`imported_at` text NOT NULL,
	`pattern` text NOT NULL,
	PRIMARY KEY(`id`, `version`)
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`pattern_id` text NOT NULL,
	`pattern_version` integer NOT NULL,
	`record` text NOT NULL,
	FOREIGN KEY (`pattern_id`,`pattern_version`) REFERENCES `patterns`(`id`,`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `server` (
	`id` text PRIMARY KEY NOT NULL
);
