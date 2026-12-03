ALTER TABLE "cell_runs" DROP CONSTRAINT "cell_runs_connector_digest_shape";--> statement-breakpoint
ALTER TABLE "cell_runs" ADD COLUMN "protocol_version" text;--> statement-breakpoint
ALTER TABLE "cell_runs" ADD COLUMN "manifest_sha256" text;--> statement-breakpoint
ALTER TABLE "cell_runs" ADD COLUMN "result_outcome" text;--> statement-breakpoint
ALTER TABLE "cell_runs" ADD COLUMN "evidence" jsonb;--> statement-breakpoint
ALTER TABLE "cell_runs" ADD COLUMN "observed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cell_runs" ADD CONSTRAINT "cell_runs_connector_digest_shape" CHECK (("cell_runs"."manifest_sha256" is null or "cell_runs"."manifest_sha256" ~ '^[0-9a-f]{64}$') and ("cell_runs"."artifact_sha256" is null or "cell_runs"."artifact_sha256" ~ '^[0-9a-f]{64}$') and ("cell_runs"."registry_sha256" is null or "cell_runs"."registry_sha256" ~ '^[0-9a-f]{64}$'));