ALTER TABLE "connector_column_pins" DROP CONSTRAINT "connector_column_pins_manifest_digest_shape";--> statement-breakpoint
ALTER TABLE "connector_column_pins" DROP CONSTRAINT "connector_column_pins_column_id_columns_id_fk";
--> statement-breakpoint
ALTER TABLE "connector_column_pins" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "connector_column_pins" ADD COLUMN "table_id" uuid;--> statement-breakpoint
ALTER TABLE "connector_column_pins" ADD COLUMN "connector_version" text;--> statement-breakpoint
ALTER TABLE "connector_column_pins" ADD COLUMN "artifact_sha256" text;--> statement-breakpoint
ALTER TABLE "connector_column_pins" ADD COLUMN "registry_sha256" text;--> statement-breakpoint
ALTER TABLE "connector_column_pins" ADD COLUMN "publisher_key_ids" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
UPDATE "connector_column_pins" AS pin
SET
  "workspace_id" = column_record."workspace_id",
  "table_id" = column_record."table_id",
  "connector_version" = COALESCE(column_record."configuration"->>'connectorVersion', '1.0.0'),
  "artifact_sha256" = column_record."configuration"->>'artifactSha256',
  "registry_sha256" = column_record."configuration"->>'registrySha256',
  "publisher_key_ids" = COALESCE(
    ARRAY(SELECT jsonb_array_elements_text(column_record."configuration"->'publisherKeyIds')),
    '{}'::text[]
  )
FROM "columns" AS column_record
WHERE column_record."id" = pin."column_id";--> statement-breakpoint
ALTER TABLE "connector_column_pins" ALTER COLUMN "workspace_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "connector_column_pins" ALTER COLUMN "table_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "connector_column_pins" ALTER COLUMN "connector_version" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "connector_column_pins" ADD CONSTRAINT "connector_column_pins_column_table_workspace_fk" FOREIGN KEY ("column_id","table_id","workspace_id") REFERENCES "public"."columns"("id","table_id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "connector_column_pins_workspace_table_idx" ON "connector_column_pins" USING btree ("workspace_id","table_id");--> statement-breakpoint
ALTER TABLE "connector_column_pins" ADD CONSTRAINT "connector_column_pins_version_shape" CHECK ("connector_column_pins"."connector_version" ~ '^[0-9]+[.][0-9]+[.][0-9]+(-[0-9A-Za-z.-]+)?$');--> statement-breakpoint
ALTER TABLE "connector_column_pins" ADD CONSTRAINT "connector_column_pins_digest_shape" CHECK (("connector_column_pins"."manifest_sha256" is null or "connector_column_pins"."manifest_sha256" ~ '^[0-9a-f]{64}$') and ("connector_column_pins"."artifact_sha256" is null or "connector_column_pins"."artifact_sha256" ~ '^[0-9a-f]{64}$') and ("connector_column_pins"."registry_sha256" is null or "connector_column_pins"."registry_sha256" ~ '^[0-9a-f]{64}$'));--> statement-breakpoint
ALTER TABLE "connector_column_pins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "connector_column_pins" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tenant_member_access" ON "connector_column_pins" AS PERMISSIVE FOR ALL TO public USING (byok_grid_private.is_workspace_member("connector_column_pins"."workspace_id")) WITH CHECK (byok_grid_private.is_workspace_member("connector_column_pins"."workspace_id"));--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'byok_grid_web') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "connector_column_pins" TO byok_grid_web;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'byok_grid_worker') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "connector_column_pins" TO byok_grid_worker;
  END IF;
END $$;
