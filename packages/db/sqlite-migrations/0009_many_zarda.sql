CREATE TABLE `worker_heartbeats` (
	`worker_id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`observed_at` integer NOT NULL,
	`started_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `worker_heartbeats_kind_observed_idx` ON `worker_heartbeats` (`kind`,`observed_at`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_cell_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`cell_id` text NOT NULL,
	`credential_id` text,
	`connector_id` text NOT NULL,
	`connector_version` text DEFAULT '1.0.0' NOT NULL,
	`protocol_version` text,
	`manifest_sha256` text,
	`artifact_sha256` text,
	`registry_sha256` text,
	`publisher_key_ids` text DEFAULT '[]' NOT NULL,
	`action_id` text NOT NULL,
	`input` text NOT NULL,
	`input_fingerprint` text NOT NULL,
	`allowed_hosts` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`attempt` integer DEFAULT 0 NOT NULL,
	`output` text,
	`result_outcome` text,
	`evidence` text,
	`observed_at` integer,
	`error_code` text,
	`error_message` text,
	`started_at` integer,
	`finished_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cell_id`,`workspace_id`) REFERENCES `cells`(`id`,`workspace_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`credential_id`,`workspace_id`) REFERENCES `credentials`(`id`,`workspace_id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "cell_runs_valid_state" CHECK("__new_cell_runs"."status" in ('queued', 'running', 'succeeded', 'failed', 'cancelled') and "__new_cell_runs"."attempt" >= 0),
	CONSTRAINT "cell_runs_json_arrays" CHECK(json_valid("__new_cell_runs"."publisher_key_ids") and json_type("__new_cell_runs"."publisher_key_ids") = 'array' and json_valid("__new_cell_runs"."allowed_hosts") and json_type("__new_cell_runs"."allowed_hosts") = 'array' and json_valid("__new_cell_runs"."input")),
	CONSTRAINT "cell_runs_connector_digest_shape" CHECK(("__new_cell_runs"."manifest_sha256" is null or (length("__new_cell_runs"."manifest_sha256") = 64 and "__new_cell_runs"."manifest_sha256" not glob '*[^0-9a-f]*')) and ("__new_cell_runs"."artifact_sha256" is null or (length("__new_cell_runs"."artifact_sha256") = 64 and "__new_cell_runs"."artifact_sha256" not glob '*[^0-9a-f]*')) and ("__new_cell_runs"."registry_sha256" is null or (length("__new_cell_runs"."registry_sha256") = 64 and "__new_cell_runs"."registry_sha256" not glob '*[^0-9a-f]*')))
);
--> statement-breakpoint
INSERT INTO `__new_cell_runs`("id", "workspace_id", "cell_id", "credential_id", "connector_id", "connector_version", "protocol_version", "manifest_sha256", "artifact_sha256", "registry_sha256", "publisher_key_ids", "action_id", "input", "input_fingerprint", "allowed_hosts", "status", "attempt", "output", "result_outcome", "evidence", "observed_at", "error_code", "error_message", "started_at", "finished_at", "created_at", "updated_at") SELECT "id", "workspace_id", "cell_id", "credential_id", "connector_id", "connector_version", NULL, NULL, "artifact_sha256", "registry_sha256", "publisher_key_ids", "action_id", "input", "input_fingerprint", "allowed_hosts", "status", "attempt", "output", NULL, NULL, NULL, "error_code", "error_message", "started_at", "finished_at", "created_at", "updated_at" FROM `cell_runs`;--> statement-breakpoint
DROP TABLE `cell_runs`;--> statement-breakpoint
ALTER TABLE `__new_cell_runs` RENAME TO `cell_runs`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `cell_runs_cell_created_idx` ON `cell_runs` (`cell_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `cell_runs_workspace_status_idx` ON `cell_runs` (`workspace_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `cell_runs_id_workspace_unique` ON `cell_runs` (`id`,`workspace_id`);