CREATE TABLE "connector_column_pins" (
	"column_id" uuid PRIMARY KEY NOT NULL,
	"allowed_hosts" text[] DEFAULT '{}'::text[] NOT NULL,
	"manifest_sha256" text,
	"protocol_version" text NOT NULL,
	CONSTRAINT "connector_column_pins_manifest_digest_shape" CHECK ("connector_column_pins"."manifest_sha256" is null or "connector_column_pins"."manifest_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "connector_column_pins_protocol_version" CHECK ("connector_column_pins"."protocol_version" in ('1.0', '1.1', '1.2'))
);
--> statement-breakpoint
ALTER TABLE "connector_column_pins" ADD CONSTRAINT "connector_column_pins_column_id_columns_id_fk" FOREIGN KEY ("column_id") REFERENCES "public"."columns"("id") ON DELETE cascade ON UPDATE no action;