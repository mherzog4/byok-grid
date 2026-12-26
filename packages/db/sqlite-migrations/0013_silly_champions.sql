CREATE TABLE `template_installations` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`template_id` text NOT NULL,
	`bundle_digest` text NOT NULL,
	`request_digest` text NOT NULL,
	`request_fingerprint` text NOT NULL,
	`result` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "template_installations_bundle_digest" CHECK(length("template_installations"."bundle_digest") = 64 and "template_installations"."bundle_digest" not glob '*[^0-9a-f]*'),
	CONSTRAINT "template_installations_request_digest" CHECK(length("template_installations"."request_digest") = 64 and "template_installations"."request_digest" not glob '*[^0-9a-f]*'),
	CONSTRAINT "template_installations_request_fingerprint" CHECK(length("template_installations"."request_fingerprint") = 64 and "template_installations"."request_fingerprint" not glob '*[^0-9a-f]*'),
	CONSTRAINT "template_installations_result_json" CHECK(json_valid("template_installations"."result") and json_type("template_installations"."result") = 'object')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `template_installations_workspace_template_unique` ON `template_installations` (`workspace_id`,`template_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `template_installations_workspace_request_unique` ON `template_installations` (`workspace_id`,`request_digest`);--> statement-breakpoint
CREATE INDEX `template_installations_workspace_created_idx` ON `template_installations` (`workspace_id`,`created_at`);