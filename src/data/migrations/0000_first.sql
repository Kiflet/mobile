CREATE TABLE `diag_log` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`kind` text NOT NULL,
	`detail` text
);
--> statement-breakpoint
CREATE TABLE `drafts` (
	`driver_id` text NOT NULL,
	`shipment_id` text NOT NULL,
	`form` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`driver_id`, `shipment_id`)
);
--> statement-breakpoint
CREATE TABLE `files` (
	`id` text PRIMARY KEY NOT NULL,
	`driver_id` text NOT NULL,
	`owner` text NOT NULL,
	`kind` text NOT NULL,
	`uri` text NOT NULL,
	`bytes` integer NOT NULL,
	`md5` text NOT NULL,
	`taken_at` integer NOT NULL,
	`lat` real,
	`lng` real,
	`storage_key` text,
	`state` text DEFAULT 'local' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `files_owner` ON `files` (`driver_id`,`owner`);--> statement-breakpoint
CREATE TABLE `messages` (
	`driver_id` text NOT NULL,
	`id` text NOT NULL,
	`shipment_id` text,
	`kind` text,
	`from` text,
	`body` text NOT NULL,
	`note` text,
	`at` integer NOT NULL,
	`seen_at` integer,
	PRIMARY KEY(`driver_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `notices` (
	`id` text PRIMARY KEY NOT NULL,
	`driver_id` text NOT NULL,
	`shipment_ref` text,
	`code` text NOT NULL,
	`message` text,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `outbox` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_id` text NOT NULL,
	`driver_id` text NOT NULL,
	`kind` text NOT NULL,
	`shipment_id` text NOT NULL,
	`payload` text NOT NULL,
	`recorded_at` integer NOT NULL,
	`send_after` integer,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `outbox_client_id_unique` ON `outbox` (`client_id`);--> statement-breakpoint
CREATE INDEX `outbox_load` ON `outbox` (`driver_id`,`shipment_id`,`seq`);--> statement-breakpoint
CREATE TABLE `positions` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_id` text NOT NULL,
	`driver_id` text NOT NULL,
	`shipment_id` text,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`accuracy_m` real,
	`speed_kph` real,
	`heading` real,
	`battery` integer,
	`mocked` integer DEFAULT false NOT NULL,
	`recorded_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`driver_id` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`changed_at` integer NOT NULL,
	`confirmed` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`driver_id`, `key`)
);
--> statement-breakpoint
CREATE TABLE `shipments` (
	`driver_id` text NOT NULL,
	`id` text NOT NULL,
	`tracking_number` text NOT NULL,
	`ref` text NOT NULL,
	`status` text NOT NULL,
	`status_reason` text,
	`priority` text NOT NULL,
	`eta` integer,
	`delivered_at` integer,
	`updated_at` integer NOT NULL,
	`json` text NOT NULL,
	PRIMARY KEY(`driver_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `usage` (
	`day` text PRIMARY KEY NOT NULL,
	`bytes_up` integer DEFAULT 0 NOT NULL,
	`bytes_down` integer DEFAULT 0 NOT NULL
);
