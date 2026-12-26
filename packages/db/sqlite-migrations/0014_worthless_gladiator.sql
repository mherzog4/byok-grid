CREATE TABLE `assistant_questions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`table_id` text NOT NULL,
	`user_id` text,
	`credential_id` text,
	`connector_id` text NOT NULL,
	`question` text NOT NULL,
	`answer` text,
	`status` text DEFAULT 'queued' NOT NULL,
	`error_message` text,
	`total_tokens` integer,
	`started_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`table_id`,`workspace_id`) REFERENCES `data_tables`(`id`,`workspace_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "assistant_questions_valid_status" CHECK("assistant_questions"."status" in ('queued', 'running', 'succeeded', 'failed'))
);
--> statement-breakpoint
CREATE INDEX `assistant_questions_table_created_idx` ON `assistant_questions` (`workspace_id`,`table_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `assistant_questions_spend_idx` ON `assistant_questions` (`workspace_id`,`connector_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `provider_budgets` (
	`workspace_id` text NOT NULL,
	`connector_id` text NOT NULL,
	`period` text NOT NULL,
	`max_requests` integer,
	`max_tokens` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	PRIMARY KEY(`workspace_id`, `connector_id`, `period`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "provider_budgets_valid_period" CHECK("provider_budgets"."period" in ('day', 'month')),
	CONSTRAINT "provider_budgets_positive_limits" CHECK(("provider_budgets"."max_requests" is null or "provider_budgets"."max_requests" >= 0) and ("provider_budgets"."max_tokens" is null or "provider_budgets"."max_tokens" >= 0))
);
--> statement-breakpoint
CREATE TABLE `workspace_connector_installs` (
	`workspace_id` text NOT NULL,
	`connector_id` text NOT NULL,
	`installed_by_user_id` text,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	PRIMARY KEY(`workspace_id`, `connector_id`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`installed_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
