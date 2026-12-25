// Written by scripts/new-migration.mjs from the .sql files. Don't edit.
export const migrations: readonly (readonly string[])[] = [
  [
    "CREATE TABLE `diag_log` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,\n\t`at` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`detail` text\n);",
    "CREATE TABLE `drafts` (\n\t`driver_id` text NOT NULL,\n\t`shipment_id` text NOT NULL,\n\t`form` text NOT NULL,\n\t`updated_at` integer NOT NULL,\n\tPRIMARY KEY(`driver_id`, `shipment_id`)\n);",
    "CREATE TABLE `files` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`driver_id` text NOT NULL,\n\t`owner` text NOT NULL,\n\t`kind` text NOT NULL,\n\t`uri` text NOT NULL,\n\t`bytes` integer NOT NULL,\n\t`md5` text NOT NULL,\n\t`taken_at` integer NOT NULL,\n\t`lat` real,\n\t`lng` real,\n\t`storage_key` text,\n\t`state` text DEFAULT 'local' NOT NULL\n);",
    "CREATE INDEX `files_owner` ON `files` (`driver_id`,`owner`);",
    "CREATE TABLE `messages` (\n\t`driver_id` text NOT NULL,\n\t`id` text NOT NULL,\n\t`shipment_id` text,\n\t`kind` text,\n\t`from` text,\n\t`body` text NOT NULL,\n\t`note` text,\n\t`at` integer NOT NULL,\n\t`seen_at` integer,\n\tPRIMARY KEY(`driver_id`, `id`)\n);",
    "CREATE TABLE `meta` (\n\t`key` text PRIMARY KEY NOT NULL,\n\t`value` text NOT NULL\n);",
    "CREATE TABLE `notices` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`driver_id` text NOT NULL,\n\t`shipment_ref` text,\n\t`code` text NOT NULL,\n\t`message` text,\n\t`at` integer NOT NULL\n);",
    "CREATE TABLE `outbox` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,\n\t`client_id` text NOT NULL,\n\t`driver_id` text NOT NULL,\n\t`kind` text NOT NULL,\n\t`shipment_id` text NOT NULL,\n\t`payload` text NOT NULL,\n\t`recorded_at` integer NOT NULL,\n\t`send_after` integer,\n\t`attempts` integer DEFAULT 0 NOT NULL,\n\t`last_error` text\n);",
    "CREATE UNIQUE INDEX `outbox_client_id_unique` ON `outbox` (`client_id`);",
    "CREATE INDEX `outbox_load` ON `outbox` (`driver_id`,`shipment_id`,`seq`);",
    "CREATE TABLE `positions` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,\n\t`client_id` text NOT NULL,\n\t`driver_id` text NOT NULL,\n\t`shipment_id` text,\n\t`lat` real NOT NULL,\n\t`lng` real NOT NULL,\n\t`accuracy_m` real,\n\t`speed_kph` real,\n\t`heading` real,\n\t`battery` integer,\n\t`mocked` integer DEFAULT false NOT NULL,\n\t`recorded_at` integer NOT NULL\n);",
    "CREATE TABLE `settings` (\n\t`driver_id` text NOT NULL,\n\t`key` text NOT NULL,\n\t`value` text NOT NULL,\n\t`changed_at` integer NOT NULL,\n\t`confirmed` integer DEFAULT false NOT NULL,\n\tPRIMARY KEY(`driver_id`, `key`)\n);",
    "CREATE TABLE `shipments` (\n\t`driver_id` text NOT NULL,\n\t`id` text NOT NULL,\n\t`tracking_number` text NOT NULL,\n\t`ref` text NOT NULL,\n\t`status` text NOT NULL,\n\t`status_reason` text,\n\t`priority` text NOT NULL,\n\t`eta` integer,\n\t`delivered_at` integer,\n\t`updated_at` integer NOT NULL,\n\t`json` text NOT NULL,\n\tPRIMARY KEY(`driver_id`, `id`)\n);",
    "CREATE TABLE `usage` (\n\t`day` text PRIMARY KEY NOT NULL,\n\t`bytes_up` integer DEFAULT 0 NOT NULL,\n\t`bytes_down` integer DEFAULT 0 NOT NULL\n);",
  ],
  [
    "ALTER TABLE `messages` ADD `tracking_number` text;",
    "ALTER TABLE `notices` ADD `kind` text;",
    "ALTER TABLE `shipments` ADD `removed_reason` text;",
  ],
  ["ALTER TABLE `outbox` ADD `sms` text;"],
];
