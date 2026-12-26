CREATE TABLE `connector_column_pins` (
	`column_id` text PRIMARY KEY NOT NULL,
	`allowed_hosts` text DEFAULT '[]' NOT NULL,
	`manifest_sha256` text,
	`protocol_version` text NOT NULL,
	FOREIGN KEY (`column_id`) REFERENCES `columns`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "connector_column_pins_allowed_hosts_json" CHECK(json_valid("connector_column_pins"."allowed_hosts") and json_type("connector_column_pins"."allowed_hosts") = 'array'),
	CONSTRAINT "connector_column_pins_manifest_digest_shape" CHECK("connector_column_pins"."manifest_sha256" is null or (length("connector_column_pins"."manifest_sha256") = 64 and "connector_column_pins"."manifest_sha256" not glob '*[^0-9a-f]*')),
	CONSTRAINT "connector_column_pins_protocol_version" CHECK("connector_column_pins"."protocol_version" in ('1.0', '1.1', '1.2'))
);
