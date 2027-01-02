# Features

Verified on `mherzog4/byok-grid` `main` at commit `5102a69`. Every item is implemented on that branch; optional items need extra setup by the person hosting BYOK Table. This list was compiled by reading the repository, without running the app.

## Getting Started

- **Local workspace without an account:** Open a single-user workspace directly, with no signup or sign-in. (`apps/web/src/lib/local-owner.ts`, `apps/web/src/app/page.tsx`)
- **Quickstart with demo data:** Run `npm install` and `npm run quickstart` to create local configuration with a new master key, migrate the database, start the app and worker, and add five sample rows. The built-in demo connector returns fake company data without a key or a network call. (`scripts/quickstart.mjs`, `packages/connectors/src/demo.ts`)
- **GTM template:** Preview and install the BYOK GTM company qualification template, which creates three tables, a saved view, four fictitious company rows, and a draft workflow that enriches companies with Hunter and qualifies them with OpenAI. Installing it neither publishes nor runs the workflow, and credentials are chosen by the user at import time. (`apps/web/src/app/app/workflow-template-card.tsx`, `apps/web/src/lib/byok-gtm-template.ts`, `packages/db/src/sqlite/templates.ts`)

## Grid & Editing

- **Multiple tables:** Create, rename, and switch between up to 100 tables per workspace, with up to 256 columns per table. Each table is created together with its first input column. (`packages/domain/src/table-policy.ts`, `packages/db/src/sqlite/tables.ts`, `apps/web/src/app/app/table-manager.tsx`)
- **Typed cells:** Store and edit five input types: text, number, boolean, timestamp, and JSON, up to 256 KiB per manually entered value. Each edit carries the cell version, so a stale edit is rejected instead of overwriting a newer one. (`packages/domain/src/cell-values.ts`, `packages/db/src/sqlite/grid.ts`)
- **Virtualized grid and search:** Scroll through tables that load rows a page at a time and render only visible rows, and search a table with SQLite full-text search. (`apps/web/src/app/app/grid-editor.tsx`, `packages/domain/src/grid-search-policy.ts`, `docs/adr/0035-sqlite-first-application-core.md`)
- **Formulas:** Write nested formula columns with 12 functions: ADD, COALESCE, CONCAT, DIVIDE, EQUALS, GET, IF, LOWER, MULTIPLY, SUBTRACT, TRIM, and UPPER. Formulas reference other columns, including JSON fields through GET, and dependent formulas recompute automatically; the app rejects cyclic references and never executes user-supplied JavaScript. (`packages/domain/src/formulas.ts`, `packages/domain/src/formula-language.ts`, `packages/db/src/sqlite/formulas.ts`)
- **Saved views:** Save up to 50 views per table with nested AND/OR filters on values, empty cells, or run status, plus ascending or descending sorting with empty values last. Export a view to CSV or run enrichment only on the rows in that view. (`packages/domain/src/grid-view-policy.ts`, `packages/db/src/sqlite/grid-views.ts`, `apps/web/src/app/app/saved-view-panel.tsx`)
- **Column editing and type conversion:** Rename columns and change a connector's prompt or model settings. Preview a conversion of an input column to another type before confirming it. (`apps/web/src/app/app/column-settings-form.tsx`, `packages/domain/src/column-conversion-policy.ts`, `packages/db/src/sqlite/schema-lifecycle.ts`)
- **Archive and restore:** Preview the effect of archiving a table or column, confirm with its exact name, and restore it later. Archiving is blocked while dependencies or in-flight work prevent it. (`packages/db/src/sqlite/schema-lifecycle.ts`, `apps/web/src/app/app/schema-lifecycle-panel.tsx`)
- **Cell history:** See earlier runs of an enrichment cell, including the connector version, tokens, latency, and errors, compare with the previous value, and restore the value from an earlier successful run. (`packages/db/src/sqlite/run-insights.ts`, `apps/web/src/app/app/cell-detail-panel.tsx`)

## Enrichment & Waterfalls

- **Built-in connectors:** Use seven built-in connectors: Hunter (find professional email addresses for a company domain), HubSpot (read and update contacts), OpenAI, Anthropic, and OpenRouter (generate text for each row), a generic HTTPS API connector, and Demo data. An eighth, Local model, is optional and available only when the host sets `BYOK_GRID_LOCAL_MODEL_URL`, for example to a local Ollama server. (`packages/connectors/src/index.ts`, `packages/connectors/catalog/built-in-capabilities.json`, `packages/connectors/src/local-model.ts`)
- **Own API keys:** Add provider credentials to a workspace and revoke them; enrichment then runs on those credentials. (`apps/web/src/app/app/credential-panel.tsx`, `packages/db/src/sqlite/credentials.ts`)
- **HTTPS lookups and OpenAPI import:** Turn any configured HTTPS JSON endpoint into an enrichment column, optionally authenticated with a stored credential. Pick a GET operation from an OpenAPI 3 JSON document to prefill the form; supported operations have an HTTPS server, no path parameters, and a query parameter. (`packages/connectors/src/http.ts`, `packages/domain/src/openapi-import.ts`, `apps/web/src/app/app/enrichment-column-form.tsx`)
- **Waterfalls:** Chain 2 to 10 HTTP providers in order and stop at the first match. A no-match moves to the next provider, rate limits retry the current provider, and invalid input or provider errors stop the run; retries resume without repeating providers that already returned no match. (`apps/web/src/app/app/waterfall-column-form.tsx`, `packages/domain/src/waterfall-policy.ts`, `apps/workflow-worker/src/waterfall.ts`)
- **Adaptive waterfall suggestions:** See each provider's hit rate and get a suggested provider order after 20 attempts per provider. Providers with fewer attempts keep their position, and the user can reorder providers for future runs. (`packages/db/src/sqlite/run-insights.ts`, `packages/domain/src/waterfall-policy.ts`)
- **Run one cell, a sample, or many rows:** Run a single cell, try five rows, or preview a bulk run over selected or saved-view rows before starting it. Follow progress live and cancel remaining work. (`apps/web/src/app/app/grid-editor.tsx`, `packages/db/src/sqlite/bulk-runs.ts`, `apps/workflow-worker/src/expand-bulk-run.ts`)
- **Conditional and automatic enrichment:** Run enrichment manually, or opt in to rerun it when input columns change. Set an "Only run if" condition (is not empty, is empty, equals, does not equal, contains) to skip rows before any provider call. (`packages/domain/src/automatic-enrichment-policy.ts`, `packages/db/src/sqlite/row-automations.ts`, `packages/domain/src/run-condition.ts`)
- **Budgets and ceilings:** Set daily or monthly request and token limits per provider; the worker checks them before provider calls. The host can also set deployment-wide limits for bulk runs. Budgets count requests and tokens, not money. (`apps/web/src/app/api/workspaces/[workspaceId]/budgets/route.ts`, `packages/db/src/sqlite/run-insights.ts`, `apps/workflow-worker/src/execute-cell-run.ts`)
- **Evaluate columns:** Score AI or formula columns against a column of known answers, ignoring differences in case and whitespace, and compare accuracy, tokens, and latency. (`apps/web/src/app/app/insights-panel.tsx`, `packages/db/src/sqlite/run-insights.ts`)
- **Ask this table:** Chat with a chosen AI provider about the current table, using its first 200 rows (at most 60,000 characters). The assistant is read-only and its requests count toward the provider budget. (`apps/web/src/app/app/assistant-panel.tsx`, `packages/db/src/sqlite/assistant.ts`, `apps/workflow-worker/src/answer-assistant-question.ts`)

## Import & Export

- **CSV import and export:** Import CSV files up to 50 MiB through staging that survives worker restarts. Export a table or saved view as CSV, with protection against spreadsheet formula injection. (`apps/web/src/app/app/csv-import-panel.tsx`, `packages/db/src/sqlite/imports.ts`, `apps/web/src/lib/csv.ts`, `apps/web/src/app/api/workspaces/[workspaceId]/tables/[tableId]/exports/csv/route.ts`)
- **Scheduled sources:** Pull HTTPS JSON data, with optional cursor pagination, manually or every 15 minutes, every hour, every 6 hours, or daily. Rows are inserted or updated by a stable key, and sources can be paused and resumed; missing records are kept by default and can optionally be archived after a complete snapshot. (`packages/domain/src/source-policy.ts`, `packages/db/src/sqlite/sources.ts`, `apps/workflow-worker/src/source-scheduler.ts`)
- **HubSpot sync:** Sync changed HubSpot contacts incrementally, and write mapped columns back to HubSpot contacts manually or automatically for rows matching a filter. A preview shows which HubSpot properties would change before sending. (`packages/connectors/src/hubspot.ts`, `packages/db/src/sqlite/writebacks.ts`, `apps/web/src/app/app/writeback-panel.tsx`)
- **Push ingestion:** Create a table-specific endpoint with a revocable token, shown once, that accepts up to 1,000 records or 5 MiB per batch from any data tool. (`packages/domain/src/ingestion-policy.ts`, `packages/db/src/sqlite/ingestion.ts`, `apps/web/src/app/app/ingestion-panel.tsx`)
- **Airbyte destination (optional):** Send Airbyte streams into BYOK Table tables with the bundled Airbyte destination. (`packages/airbyte-destination/README.md`, `packages/airbyte-destination/src/destination.ts`)
- **Signed webhooks:** Send a row to an HTTPS endpoint as a signed webhook, manually or automatically when the row settles, and review delivery and retry history. (`packages/domain/src/webhook-policy.ts`, `apps/workflow-worker/src/execute-webhook-delivery.ts`, `apps/web/src/app/app/webhook-panel.tsx`)

## Visual Workflows

- **React Flow editor:** Build workflows on a canvas with five node types: table-row trigger, column enrichment, filter with matching and non-matching branches, write to table, and send webhook. A workflow can have up to 100 nodes and 200 edges. (`apps/web/src/app/app/workflow-editor.tsx`, `packages/domain/src/workflow-policy.ts`, `apps/workflow-worker/src/execute-step.ts`)
- **Drafts and published versions:** Save incomplete drafts, get validation errors before publishing, and publish each change as a new immutable version. Conflicting saves are rejected. (`packages/db/src/sqlite/workflows.ts`, `packages/domain/src/workflow-compiler.ts`)
- **Simulation:** Test a workflow on up to 20 sample rows, optionally with synthetic enrichment outputs, without calling providers or sending webhooks. (`packages/domain/src/workflow-simulation.ts`, `apps/web/src/app/app/workflow-editor.tsx`)
- **Durable runs:** Run published workflows on the TypeScript worker, which records every run and step in SQLite, retries steps, and lets the user inspect recent runs and overlay a run on the canvas. (`packages/db/src/sqlite/workflow-runs.ts`, `apps/workflow-worker/src/local-worker.ts`, `apps/web/src/app/app/workflow-panel.tsx`)

## Connectors & Extensibility

- **Connector SDK:** Build custom connectors with typed credentials, inputs, outputs, and fixed network hosts, independently of the application. (`packages/connector-sdk/README.md`, `packages/connector-sdk/src/index.ts`)
- **Community connectors (optional):** Run publisher-signed, digest-pinned WebAssembly connectors in a separate Rust/Wasmtime runner with limits on execution and memory. Connectors cannot make network requests themselves; the worker performs their HTTP requests. (`apps/connector-runner/src/lib.rs`, `packages/connectors/src/sandbox-registry.ts`, `docs/COMMUNITY_CONNECTORS.md`, `examples/connectors/reference/README.md`)
- **Connector marketplace:** Browse the signed registry configured by the host, inspect each connector's publisher, digest, and network hosts, and install or remove it for the workspace. This is an operator-configured registry, not a public hosted marketplace. (`apps/web/src/app/app/marketplace-panel.tsx`, `packages/db/src/sqlite/connector-installs.ts`)
- **Connector trust and blocking:** View connector provenance and block a connector for the workspace; blocks are checked when runs execute and can be lifted later. (`apps/web/src/app/app/connector-trust-panel.tsx`, `packages/db/src/sqlite/connector-revocations.ts`)

## MCP & Agent Integration

- **MCP server:** Connect an MCP client to a running instance with 15 tools to list workspaces and tables, read rows, add rows, write cells, run enrichment, preview, start, check, and cancel bulk runs, view and restore cell history, evaluate columns, and check waterfall and usage data. (`apps/mcp/src/server.ts`, `docs/AGENTS_AND_CLI.md`)
- **Guarded agent actions:** Agents must confirm the exact previewed rows before a bulk run and are subject to the same limits and budgets as the UI. No MCP tool deletes data, archives tables or columns, or changes budgets. (`apps/mcp/src/server.ts`, `packages/db/src/sqlite/bulk-runs.ts`)
- **CLI:** Use the command line to list workspaces and tables, read a table, check usage with `spend`, and run enrichment; `run` shows a preview and asks before starting. (`apps/mcp/src/cli.ts`)

## Storage & Architecture

- **SQLite by default:** Keep workspaces, cells, credentials, workflows, and run history in a single local SQLite file, with no separate database or scheduler required. Remote libSQL is an optional alternative. (`packages/db/src/sqlite/config.ts`, `docs/adr/0035-sqlite-first-application-core.md`)
- **Durable workers:** Execute enrichment, imports, and workflows through a SQLite outbox and run ledger that survive restarts. Hatchet can optionally replace the default local scheduler; the Hatchet service bundled in Compose is for local development only. (`apps/workflow-worker/src/config.ts`, `apps/workflow-worker/src/dispatcher.ts`, `SECURITY.md`)
- **Backup and restore:** Create and verify backups of the local database and restore a backup into a new file. (`packages/db/src/sqlite/backup.ts`, `docs/BACKUP_RESTORE.md`)
- **ClickHouse analytics (optional):** Copy selected completion events, such as successful and failed cell runs and imports, into ClickHouse. SQLite remains the source of truth. (`apps/analytics-projector/src/index.ts`, `apps/analytics-projector/src/clickhouse.ts`, `packages/domain/src/analytics-policy.ts`)
- **Operational metrics:** Monitor workers through private Prometheus metrics and health endpoints. (`apps/workflow-worker/src/operational-metrics.ts`, `docs/OBSERVABILITY.md`)
- **Workspace deletion:** Preview what deleting a workspace removes, confirm, and delete it; optional ClickHouse data is erased separately. (`apps/web/src/app/app/workspace-purge-panel.tsx`, `apps/web/src/app/api/workspaces/[workspaceId]/purge/route.ts`)

## Security & Self-Hosting

- **Encrypted credentials:** Store connector credentials encrypted with AES-256-GCM under workspace-specific keys, which are themselves wrapped by the deployment master key. Workers decrypt credentials when executing, and the host can rotate the master key. (`packages/security/src/index.ts`, `packages/db/src/sqlite/master-key-rotation.ts`)
- **Restricted outbound requests:** Connector requests pin DNS results and reject private and reserved networks. The optional local model is limited to the one origin the host configures. (`packages/connectors/src/guarded-egress.ts`, `packages/connectors/src/local-model.ts`)
- **Browser protections:** The app rejects cross-origin browser changes, applies a per-request content security policy and security headers, and limits request sizes. (`apps/web/src/lib/content-security-policy.ts`, `apps/web/src/lib/request-origin.ts`, `SECURITY.md`)
- **Access control is the host's responsibility:** BYOK Table has no built-in accounts or sessions, so the documented setup is to keep it on localhost or put it behind a VPN or identity-aware proxy. (`SECURITY.md`)
- **Vulnerability reporting:** Report security issues privately; security fixes target the latest stable release and the current development branch. (`SECURITY.md`)

## Deployment & Licensing

- **Local Node.js:** Run directly with Node.js 24.19 and npm 12, without Docker. (`package.json`, `README.md`)
- **Docker Compose:** Run the web app, worker, and migrations with `npm run self-host:up`, persisting SQLite in a named volume. Separate opt-in profiles add the connector runner, ClickHouse analytics, and development Hatchet. Release images cover amd64 and arm64. (`docker-compose.yml`, `Dockerfile`, `release-images.json`, `docs/MULTI_ARCH_IMAGE_SMOKE.md`)
- **Kubernetes (optional):** Deploy with the vendor-neutral Helm chart, which includes migrations, network policies, and optional connector-runner and analytics workloads. (`deploy/helm/byok-grid/Chart.yaml`, `deploy/helm/byok-grid/values.yaml`, `docs/KUBERNETES.md`)
- **Separate marketing site:** Host the static marketing site on Vercel, or optionally and manually on Cloudflare using a beta Alchemy profile. The Cloudflare profile hosts only the marketing site, not the product. (`docs/MARKETING_SITE.md`, `docs/ALCHEMY_CLOUDFLARE.md`)
- **MIT license:** Fork, modify, and self-host the whole repository under the MIT License, including the application, connector SDK, connectors, Airbyte destination, Helm chart, and container images. (`LICENSE`, `README.md`)
- **Support scope:** The default supported deployment is a single node running the web app, the SQLite workflow worker, and a local SQLite database. Kubernetes, remote libSQL, Hatchet, Airbyte, ClickHouse, community connectors, and the Cloudflare marketing profile are optional and outside that default support claim. (`docs/PRODUCTION_READINESS.md`)

## Not available or incomplete

- No built-in signup, sign-in, or multi-user account system; the README describes a single-user local workspace. (`README.md`, `SECURITY.md`)
- HubSpot contacts are the only native CRM integration. Provider-specific OAuth exchange, other native incremental adapters, and other CRM writebacks are not implemented or still in progress. (`README.md`)
- PostgreSQL is not a shipped database; historical PostgreSQL compatibility code remains only for legacy use. (`README.md`, `docs/adr/0035-sqlite-first-application-core.md`)
