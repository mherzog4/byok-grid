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
