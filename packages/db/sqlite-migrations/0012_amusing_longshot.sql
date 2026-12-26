PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_connector_column_pins` (
	`column_id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`table_id` text NOT NULL,
	`connector_version` text NOT NULL,
	`allowed_hosts` text DEFAULT '[]' NOT NULL,
	`manifest_sha256` text,
	`artifact_sha256` text,
	`registry_sha256` text,
	`publisher_key_ids` text DEFAULT '[]' NOT NULL,
	`protocol_version` text NOT NULL,
	FOREIGN KEY (`column_id`,`table_id`,`workspace_id`) REFERENCES `columns`(`id`,`table_id`,`workspace_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "connector_column_pins_allowed_hosts_json" CHECK(json_valid("__new_connector_column_pins"."allowed_hosts") and json_type("__new_connector_column_pins"."allowed_hosts") = 'array'),
	CONSTRAINT "connector_column_pins_publisher_key_ids_json" CHECK(json_valid("__new_connector_column_pins"."publisher_key_ids") and json_type("__new_connector_column_pins"."publisher_key_ids") = 'array'),
	CONSTRAINT "connector_column_pins_version_shape" CHECK("__new_connector_column_pins"."connector_version" glob '[0-9]*.[0-9]*.[0-9]*'),
	CONSTRAINT "connector_column_pins_digest_shape" CHECK(("__new_connector_column_pins"."manifest_sha256" is null or (length("__new_connector_column_pins"."manifest_sha256") = 64 and "__new_connector_column_pins"."manifest_sha256" not glob '*[^0-9a-f]*')) and ("__new_connector_column_pins"."artifact_sha256" is null or (length("__new_connector_column_pins"."artifact_sha256") = 64 and "__new_connector_column_pins"."artifact_sha256" not glob '*[^0-9a-f]*')) and ("__new_connector_column_pins"."registry_sha256" is null or (length("__new_connector_column_pins"."registry_sha256") = 64 and "__new_connector_column_pins"."registry_sha256" not glob '*[^0-9a-f]*'))),
	CONSTRAINT "connector_column_pins_protocol_version" CHECK("__new_connector_column_pins"."protocol_version" in ('1.0', '1.1', '1.2'))
);
--> statement-breakpoint
INSERT INTO `__new_connector_column_pins`("column_id", "workspace_id", "table_id", "connector_version", "allowed_hosts", "manifest_sha256", "artifact_sha256", "registry_sha256", "publisher_key_ids", "protocol_version")
SELECT
  pin.`column_id`,
  column_record.`workspace_id`,
  column_record.`table_id`,
  coalesce(json_extract(column_record.`configuration`, '$.connectorVersion'), '1.0.0'),
  pin.`allowed_hosts`,
  pin.`manifest_sha256`,
  json_extract(column_record.`configuration`, '$.artifactSha256'),
  json_extract(column_record.`configuration`, '$.registrySha256'),
  coalesce(json_extract(column_record.`configuration`, '$.publisherKeyIds'), '[]'),
  pin.`protocol_version`
FROM `connector_column_pins` AS pin
INNER JOIN `columns` AS column_record ON column_record.`id` = pin.`column_id`;--> statement-breakpoint
DROP TABLE `connector_column_pins`;--> statement-breakpoint
ALTER TABLE `__new_connector_column_pins` RENAME TO `connector_column_pins`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `connector_column_pins_workspace_table_idx` ON `connector_column_pins` (`workspace_id`,`table_id`);