# GTM Grid gap analysis

Research date: 2026-12-19. Competitor version: GTM Grid 1.14.0 (commit
`f27d5aa`, 2026-07-31). Our version: byok-grid 0.1.0 (branch
`codex/v0.1.0-stable-promotion-rc5`).

## Summary

- The GTM Grid product is not a web app. The Vercel site has only marketing
  pages, `/download`, and `/docs/attio`. The product is a desktop app (Electron
  shell in the source, "Tauri v2" on the site) plus a Next.js tRPC backend.
  The full source is public at `github.com/badapplesdotdev/gtm-grid` under
  FSL-1.1-MIT. This analysis reads that source as the primary source for the
  in-app product. (Evidence: probes in "Method"; competitor `README.md:3`,
  `README.md:367-370`, `packages/desktop/electron/main.ts`.)
- Their core idea is "every column is a function", driven by an AI agent. The
  app has a chat panel for Claude Code, Codex, and Cursor. An MCP server with
  about 40 tools lets the agent build and run tables. We have no agent surface,
  no MCP server, and no CLI. (Competitor `packages/mcp/src/index.ts:316-910`;
  screenshot `raw-2-synced-grid.png`.)
- Their connector breadth is far larger. They ship 31 JSON connector
  manifests plus built-in AI, formula, HTTP, formatting, and cross-table
  functions. We ship three provider adapters (Hunter, OpenAI, HubSpot), a
  generic HTTP connector, and signed webhooks. (Competitor `extensions/*.json`;
  ours `apps/web/src/app/app/page.tsx:229-241`.)
- Our UI is the largest gap. Our app is one long page of stacked panels. It
  has no sidebar, no column menus, no keyboard navigation, and no cell detail
  panel. Seven finished UI components are not mounted at all: formula columns,
  waterfall columns, HTTP enrichment columns, saved views, CSV import, schema
  archive, and workspace purge. (Ours `apps/web/src/app/app/page.tsx:127-226`;
  see "UI/UX gap".)
- We win on engine depth and trust. We have saved views with server sort,
  provider waterfalls, previewed and digest-bound bulk runs with cost
  ceilings, cancellation, CRM writebacks, push ingestion, signed Wasm
  community connectors, and a Helm release. GTM Grid has none of saved views,
  row sort, waterfalls, or undo-safe cost previews. (See "Where we already
  win".)
- We also win on access. byok-grid runs with no account and no external
  database. GTM Grid requires an account and a Postgres backend even for
  self-hosting. Our licence (AGPL-3.0) is OSI open source. Theirs (FSL) forbids
  competing use for two years per release. (Competitor `README.md:3`,
  `README.md:416-421`; ours `LICENSE`, `docs/adr/0035-sqlite-first-application-core.md`.)
- Do not copy GTM Grid code, manifests, or skill files into byok-grid. The FSL
  "Competing Use" clause applies to a competing product. Use the source only as
  a reference, and write clean-room implementations. (Competitor `LICENSE`,
  `README.md:416-421`.) This is not legal advice.
- The fastest high-impact work is to mount the orphaned components inside a
  real app shell. The largest leapfrog is an agent control plane that keeps
  our safety guarantees: preview, digest, ceiling, and cancel for every agent
  action.

## Method and sources

### Competitor

1. I fetched `https://gtm-grid-web.vercel.app/` and extracted the visible
   text and links. `robots.txt` and `sitemap.xml` return the Next.js 404 page.
2. I probed `/app`, `/dashboard`, `/tables`, `/workflows`, `/login`,
   `/sign-in`, `/signup`, `/demo`, `/docs`, `/account`, `/billing`,
   `/settings`, and `/pricing`. All return 404. `/download` and `/docs/attio`
   return 200.
3. The `_buildManifest.js` file lists only `/_app`, `/_error`, and PostHog
   `/ingest/*` rewrites. The site has no app routes.
4. Playwright: I opened `/download` and `/`. Network requests showed only
   page and static loads, with no product API calls.
5. The home page links to the public repository. I cloned
   `https://github.com/badapplesdotdev/gtm-grid` (shallow, commit
   `f27d5aa`) into the scratchpad and read the source. I did not build or run
   it, because it needs an account on a backend plus Postgres.
6. I did not create an account and did not enter personal data.

Screenshots, in
`/private/tmp/claude-501/s/016127831594/scratchpad/gtm-grid/shots/`:

| File                         | Content                                    | Origin                                       |
| ---------------------------- | ------------------------------------------ | -------------------------------------------- |
| `live-home-demo-grid.png`    | Marketing hero with the demo grid          | Playwright, live site                        |
| `live-download.png`          | Download page, 1.14.0 builds               | Playwright, live site                        |
| `raw-0-chooser.png`          | In-app "New table" chooser over the grid   | Competitor repo `marketing/attio-app-store/` |
| `raw-0b-connect.png`         | In-app CRM connect step                    | Competitor repo                              |
| `raw-1-wizard-configure.png` | In-app CRM sync wizard                     | Competitor repo                              |
| `raw-2-synced-grid.png`      | In-app grid, sidebar, toolbar, agent panel | Competitor repo                              |
| `raw-3-sync-log.png`         | In-app CRM sync log                        | Competitor repo                              |

The `raw-*` images are product screenshots that the competitor publishes in
its own repository. They show version `1.0.0-e2e`, so details can differ from
1.14.0.

Competitor source paths below are relative to the cloned repository root.

### byok-grid

I read `README.md`, `docs/adr/`, `apps/web/src/`, `packages/domain/src/`,
`packages/db/src/`, and `packages/connectors/src/`. I verified each claim in
code. I did not run our app, because a dev run writes build and database
files in the repository.

## Feature matrix

Key: **Yes** = shipped and reachable. **API only** = code and endpoint exist,
but the UI does not expose it. **No** = not found.

| Capability                 | GTM Grid                                                                              | byok-grid                                                      | Evidence                                                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Product surface            | Desktop app + backend; account required                                               | Web app; no account                                            | Theirs `README.md:3,335,367-370`; ours `apps/web/src/app/app/page.tsx:33-40`                                                                  |
| Manual column types        | text, number, boolean, date, JSON                                                     | text, number, boolean, timestamp, JSON                         | Theirs `packages/desktop/src/AddColumn.tsx:124-130`; ours `packages/domain/src/cell-values.ts:5-11`                                           |
| Function/AI column         | `ai.generate` on Anthropic, OpenAI, OpenRouter, Hermes; agent-subscription fallback   | OpenAI Responses only                                          | Theirs `packages/engine/src/connectors/ai.ts:21`, `docs/pipelines.md`; ours `packages/connectors/src/openai.ts:124`                           |
| Formula column             | JS expression in QuickJS with lodash, moment, FormulaJS                               | Safe typed AST, 11 functions, chained recompute                | Theirs `packages/engine/src/formula.ts:18`, `packages/engine/src/sandbox.ts:29`; ours `packages/domain/src/formulas.ts:8-20` (UI not mounted) |
| Custom code column         | Yes (QuickJS)                                                                         | No (by design, ADR 0017)                                       | Theirs `README.md:123,165-170`; ours `docs/adr/0017-safe-formula-language.md`                                                                 |
| HTTP request column        | Rich builder: method, query, headers, body, field pick, retries                       | Yes, host allowlist, idempotency                               | Theirs `packages/desktop/src/AddColumn.tsx:925-1140`; ours `apps/web/src/app/app/enrichment-column-form.tsx:32` (UI not mounted)              |
| Connector count            | 31 manifests + built-ins                                                              | 3 providers + HTTP + webhook                                   | Theirs `extensions/*.json`; ours `apps/web/src/app/app/page.tsx:229-241`                                                                      |
| Function catalog UI        | Categorised modal (AI, Enrich people, Find email, Verify email, Signals, …)           | Single connector form                                          | Theirs `packages/desktop/src/AddColumn.tsx:380-386`; ours `apps/web/src/app/app/connector-column-form.tsx`                                    |
| Provider waterfall         | No                                                                                    | Two-provider HTTP waterfall with checkpoints                   | Theirs: no match for `waterfall` outside a generated manifest; ours `packages/domain/src/waterfall-policy.ts` (UI not mounted)                |
| "Only run if" condition    | Yes, per column                                                                       | No per-column condition found                                  | Theirs `packages/desktop/src/AddColumn.tsx:835-850`; ours: no match                                                                           |
| Try on sample rows         | Yes ("Try rows")                                                                      | No                                                             | Theirs `packages/desktop/src/AddColumn.tsx:1141`                                                                                              |
| Run controls               | Run column, run table, limit/offset, auto-run toggle                                  | Per-cell Run; previewed bulk run with digest, ceilings, cancel | Theirs `packages/mcp/src/index.ts:510,537,813`; ours `apps/web/src/app/app/grid-editor.tsx:204-343,858-876`                                   |
| Cost estimate before run   | Credits per method; approval for large runs                                           | Row/request/token ceilings incl. retries                       | Theirs `packages/mcp/src/index.ts:224-243`; ours `docs/adr/0009-cost-aware-bulk-runs.md`                                                      |
| Filters                    | AND groups of AND/OR rules, `has_error`                                               | Nested AND/OR typed filter trees                               | Theirs `packages/desktop/src/gridView.ts:64-66`; ours `packages/domain/src/grid-view-policy.ts:27-92`                                         |
| Row sort                   | No                                                                                    | Server sort, null-last, keyset cursors                         | Theirs: no `sort` in `DataGrid.tsx`, `gridView.ts`; ours `packages/domain/src/grid-view-policy.ts:142`                                        |
| Saved views                | No (view state = hidden, pinned, filters)                                             | Shared saved views                                             | Theirs `packages/desktop/src/gridView.ts:39-43`; ours `apps/web/src/app/app/saved-view-panel.tsx` (UI not mounted)                            |
| Hide / pin columns         | Yes                                                                                   | No                                                             | Theirs `packages/desktop/src/GridViewControls.tsx:14-57`                                                                                      |
| Search                     | Agent `find_rows`                                                                     | Grid text search                                               | Theirs `packages/mcp/src/index.ts:660`; ours `apps/web/src/app/app/grid-editor.tsx:525-560`                                                   |
| Keyboard navigation        | Arrows, Home/End, PageUp/Down, Enter, F2, Shift-select, ⌘K                            | None                                                           | Theirs `packages/desktop/src/useGridKeyboardNav.ts:151-203`, `App.tsx:1977`; ours: no `onKeyDown` in `grid-editor.tsx`                        |
| Cell detail panel          | JSON flattened to pills; click to add as column                                       | Raw JSON in `<code>`                                           | Theirs `packages/desktop/src/CellDetails.tsx:1-4`; ours `apps/web/src/app/app/grid-editor.tsx:858-864`                                        |
| Virtualisation             | Rows and columns                                                                      | Rows, cursor pages                                             | Theirs `packages/desktop/src/gridVirtual.ts`, `useColumnWindow.ts`; ours `apps/web/src/app/app/grid-editor.tsx:88`                            |
| Live cell updates          | Realtime broadcast                                                                    | Polling (1 s cell, 2 s bulk)                                   | Theirs `README.md:296-303`; ours `apps/web/src/app/app/grid-editor.tsx:274-343`                                                               |
| CSV import / export        | Yes / yes                                                                             | API only / yes                                                 | Theirs `packages/desktop/src/ImportCsvModal.tsx`; ours `apps/web/src/app/app/csv-import-panel.tsx` (not mounted), `grid-editor.tsx:566`       |
| Google Sheets import       | Scheduled, per-file OAuth                                                             | No                                                             | Theirs `docs/google-sheets.md`                                                                                                                |
| CRM source                 | Attio, HubSpot pull-only sync wizard                                                  | HubSpot incremental contact source                             | Theirs `packages/desktop/src/cloud/CrmSyncWizard.tsx:1-4`; ours `docs/adr/0028-incremental-hubspot-contact-source.md`                         |
| CRM writeback              | Via connector methods only                                                            | Durable HubSpot writebacks with loop suppression               | Ours `docs/adr/0014-durable-hubspot-writebacks.md`, `apps/web/src/app/app/writeback-panel.tsx`                                                |
| Generic scheduled source   | Sheets and CRM only                                                                   | Scheduled HTTPS JSON with cursor pagination                    | Ours `docs/adr/0010-durable-scheduled-sources.md`                                                                                             |
| Inbound webhook / push     | Signed inbound webhook per table (cloud)                                              | Token-scoped push ingestion, Airbyte destination               | Theirs `README.md:127-145`; ours `docs/adr/0023-token-scoped-push-ingestion.md`                                                               |
| Outbound webhook           | Via HTTP column                                                                       | Signed durable deliveries with audit                           | Ours `docs/adr/0011-signed-webhook-deliveries.md`                                                                                             |
| Social signals source      | Trigify signals → rows                                                                | No                                                             | Theirs `packages/desktop/src/SignalsModal.tsx:145`                                                                                            |
| Cross-table lookup/push    | `table.lookup`, `table.push`                                                          | Workflow `write_table` destination                             | Theirs `docs/table-actions-plan.md`; ours `packages/domain/src/workflow-policy.ts:174`                                                        |
| Dedupe                     | Table toggle on one key                                                               | Stable-key upsert on sources/push only                         | Theirs `packages/mcp/src/index.ts:526`, `DedupePopover.tsx`                                                                                   |
| Visual workflows           | DAG: input, tool, AI, formula, HTTP, code, condition, output, sub-pipeline; versioned | DAG: trigger, enrich, filter, write table, webhook; versioned  | Theirs `packages/pipelines/src/schema.ts:20-93`; ours `packages/domain/src/workflow-policy.ts:157-181`                                        |
| AI agent panel             | Claude Code, Codex, Cursor tabs                                                       | No                                                             | Theirs `README.md:197-207`; `raw-2-synced-grid.png`                                                                                           |
| MCP server                 | ~40 tools, destructive ops need `confirm`                                             | No                                                             | Theirs `packages/mcp/src/index.ts:316-910`                                                                                                    |
| CLI                        | Yes                                                                                   | No                                                             | Theirs `README.md:147-170`                                                                                                                    |
| Agent skills per connector | `.skill.md` per extension                                                             | No                                                             | Theirs `extensions/*.skill.md`                                                                                                                |
| Custom connectors          | JSON manifest upload                                                                  | Signed Wasm registry, Apache-2.0 SDK                           | Theirs `README.md:183-195`; ours `docs/adr/0022-*.md`, `0029-*.md`                                                                            |
| Credential storage         | Local AES-256-GCM vault; workspace envelope keys                                      | Workspace envelope keys; master-key rotation                   | Theirs `README.md:304-314`; ours `docs/adr/0002-credential-boundary.md`, `0044-*.md`                                                          |
| Egress safety              | SSRF guard                                                                            | Fixed host policy, DNS pinning, private-net block              | Theirs `packages/engine/src/ssrf.ts`; ours `packages/connectors/src/guarded-egress.ts`, `hunter.ts:69`                                        |
| Multiplayer / presence     | Yes (cloud)                                                                           | Removed in fork-first commit `a2ef647`                         | Theirs `packages/desktop/src/gridPresence.ts`; ours `git show a2ef647 --stat`                                                                 |
| Share link                 | Yes                                                                                   | No                                                             | Theirs `packages/mcp/src/index.ts:910`, `cloud/ShareModal.tsx`                                                                                |
| Schema archive / restore   | Delete only                                                                           | Previewed archive with restore                                 | Ours `docs/adr/0019-recoverable-schema-lifecycle.md` (UI not mounted)                                                                         |
| Type conversion            | Not found                                                                             | Previewed atomic conversion                                    | Ours `docs/adr/0030-*.md`                                                                                                                     |
| Kubernetes / Helm          | No                                                                                    | Yes                                                            | Ours `deploy/helm/byok-grid/`                                                                                                                 |
| Pricing                    | Free local; cloud $20/$40/$99 per seat, metered "cloud actions"                       | Free, self-host                                                | Live home page text; competitor `README.md:276-294`                                                                                           |
| Licence                    | FSL-1.1-MIT (non-compete, MIT after 2 years)                                          | AGPL-3.0 app; Apache-2.0 SDK                                   | Theirs `LICENSE`; ours `LICENSE`, `package.json`                                                                                              |
| Telemetry                  | PostHog                                                                               | Not found in app UI                                            | Theirs `posthog-setup-report.md`, build manifest `/ingest/*`                                                                                  |

## UI/UX gap

### App shell

- **GTM Grid:** three-column shell. The left sidebar lists Tables, Pipelines,
  AI Providers, Tools (with "no key" badges), Functions, and Skills. The
  centre is the grid. The right rail is the agent chat. A workspace and seat
  badge sits at the bottom left. (`raw-2-synced-grid.png`.)
- **byok-grid:** a header and then ten stacked full-width sections: table
  manager, grid, credentials, connector column form, connector trust,
  webhooks, sources, ingestion, writebacks, and workflows.
  (`apps/web/src/app/app/page.tsx:127-226`.) A user must scroll past the grid
  to configure anything. Each section uses a marketing-style eyebrow and
  heading, for example "Shape your workspace"
  (`apps/web/src/app/app/table-manager.tsx:124-125`).
- **Gap:** we have no persistent navigation, and the grid is not the main
  surface. Configuration does not happen in context.

### Table toolbar

- **GTM Grid:** row and column counts, column visibility, Filter, Dedupe, a
  LIVE badge, Automate, Webhook, Share, Export CSV, and Add row. A synced
  table shows its source, match key, "Sync log", and "Sync now".
  (`raw-2-synced-grid.png`.)
- **byok-grid:** search, Export CSV, bulk-run selects (column, mode, row
  limit), and webhook and writeback selects.
  (`apps/web/src/app/app/grid-editor.tsx:521-660`.)
- **Gap:** no filter or view control in the toolbar, because the saved-view
  panel is not mounted. Bulk run uses raw `<select>` elements, not a column
  action.

### New table and import

- **GTM Grid:** one "New table" modal with five paths: Start empty, Import a
  CSV, From Social Signals, From your CRM, Driven by a webhook.
  (`raw-0-chooser.png`; `packages/desktop/src/App.tsx:720-752`.)
- **byok-grid:** table creation in the table manager only. CSV import has a
  finished panel but no mount point. Sources and ingestion live in separate
  panels far below the grid.
- **Gap:** no single "where does the data come from?" entry point.

### Add column

- **GTM Grid:** an add-column popover with manual types, and a Functions
  modal with category navigation, search, function detail, a "/" column
  chip picker, an AI model picker, "only run if" settings, and "Try rows".
  (`packages/desktop/src/AddColumn.tsx:147,380-386,388,694,835,1141`;
  `ColumnEditPanel.tsx:558`.)
- **byok-grid:** input columns in the table manager
  (`apps/web/src/app/app/table-manager.tsx:97`) and a connector column form
  below the grid. Formula, waterfall, and HTTP column forms exist but are not
  mounted.
- **Gap:** no column catalog, no preview on sample rows, and no edit of an
  existing column.

### Grid and cells

- **GTM Grid:** row and column virtualisation, keyboard navigation, pinned
  columns, inline header rename, status per cell, JSON results as a
  clickable "200" pill, and a Cell Details rail that turns JSON fields into
  new columns. (`useGridKeyboardNav.ts`, `useColumnWindow.ts`,
  `CellDetails.tsx:1-4`, live home page text.)
- **byok-grid:** row virtualisation, typed inline editors, a status text plus
  raw JSON `<code>` plus a "Run" button in each connector cell.
  (`apps/web/src/app/app/grid-editor.tsx:88,858-876,990-993`.)
- **Gap:** no keyboard model, no column menu, no detail panel, and no
  JSON-to-column extraction. A "Run" button in every cell adds visual noise.

### Automation

- **GTM Grid:** a pipelines hub and canvas. The node tray is on the left, the
  graph is in the centre, and a config, AI, and history rail is on the right.
  A trace console sits below. Nodes show run status and "run to here".
  (`docs/pipelines.md`; `packages/desktop/src/Pipelines.tsx:148,248`.)
- **byok-grid:** a React Flow editor inside the workflow panel at the bottom
  of the page, with five node kinds and a recent-run inspector.
  (`apps/web/src/app/app/workflow-panel.tsx:259`,
  `packages/domain/src/workflow-policy.ts:157-181`.)
- **Gap:** fewer node kinds (no AI, code, condition with expressions, HTTP,
  or sub-workflow). No per-node trace console.

### Connections and keys

- **GTM Grid:** a sidebar list of tools with "no key" badges, a browse-all
  extensions page with featured cards and partner perks, and personal or
  workspace scope tabs per key. (`raw-2-synced-grid.png`;
  `packages/desktop/src/Panels.tsx:272,925-1001`.)
- **byok-grid:** a "BYOK vault" panel with a provider form, plus a connector
  trust panel. (`apps/web/src/app/app/credential-panel.tsx:129-130`.)
- **Gap:** our trust and revocation model is stronger, but discovery is
  weaker.

### Onboarding, empty states, and polish

- **GTM Grid:** an onboarding flow, an agent empty state with prompt
  suggestions, a ⌘K command palette, notifications, an update flow, and
  changelog. (`cloud/onboarding/OnboardingFlow.tsx`, `App.tsx:1977`,
  `notifications.ts`, `UpdateFlow.tsx`, `changelog.ts`.)
- **byok-grid:** a starter table and an empty state in the grid
  (`apps/web/src/app/app/grid-editor.tsx:812`).

## Where we already win

1. **No account, no external database.** byok-grid opens straight into a
   local workspace on one SQLite file. GTM Grid requires sign-up against a
   backend and a Postgres instance, also for self-host.
   (Ours `apps/web/src/app/app/page.tsx:38-41`, ADR 0035; theirs
   `README.md:3,74,367-370`.)
2. **Real open source.** AGPL-3.0 for the app and Apache-2.0 for the connector
   SDK. GTM Grid uses FSL with a non-compete clause.
   (Ours `LICENSE`, `README.md` architecture section; theirs `README.md:416-421`.)
3. **Saved views and sort.** Shared saved views, nested typed filters, and
   server sort with stable keyset cursors. GTM Grid has no row sort and no
   saved views. (Ours `packages/domain/src/grid-view-policy.ts:27-142`,
   ADR 0020, ADR 0026; theirs `packages/desktop/src/gridView.ts:39-43`.)
4. **Safe bulk runs.** A preview binds the exact ordered rows to a digest.
   Deployment ceilings cap rows, requests, and tokens, including retries. A
   run is cancellable, and late results are discarded.
   (Ours `apps/web/src/app/app/grid-editor.tsx:204-270`, ADR 0009, ADR 0021,
   ADR 0034.)
5. **Waterfalls.** Ordered provider fallback with resumable no-match
   checkpoints. GTM Grid has no waterfall. (Ours
   `packages/domain/src/waterfall-policy.ts`.)
6. **Writebacks and sources.** Durable HubSpot writebacks with loop
   suppression, incremental HubSpot sources, generic scheduled HTTPS sources,
   push ingestion, and an Airbyte destination. GTM Grid CRM sync is pull-only.
   (Ours ADR 0010, 0014, 0023, 0027, 0028, `packages/airbyte-destination`;
   theirs `packages/desktop/src/cloud/CrmSyncWizard.tsx:1-4`,
   `raw-2-synced-grid.png` "pull-only".)
7. **Connector supply-chain trust.** Signed registries, digest-pinned Wasm,
   no guest imports, and emergency revocation. GTM Grid accepts an uploaded
   JSON manifest. (Ours ADR 0022, 0029, 0031; theirs
   `packages/mcp/src/index.ts:860`.)
8. **Egress control.** Fixed host policy per provider, DNS pinning, and a
   private-network block. (Ours `packages/connectors/src/guarded-egress.ts`,
   `packages/connectors/src/hunter.ts:69`.)
9. **Safe schema changes.** Previewed archive and restore, and previewed type
   conversion. GTM Grid deletes with a confirm flag. (Ours ADR 0019, ADR 0030;
   theirs `packages/mcp/src/index.ts:729-743`.)
10. **Operations.** Helm chart, network policies, backup and restore, key
    rotation, and release verification. (Ours `deploy/helm/byok-grid/`,
    `docs/BACKUP_RESTORE.md`, `docs/MASTER_KEY_ROTATION.md`.)

Most of these wins are invisible today, because the UI does not expose them.

## Gaps ranked by impact × effort

Impact: H/M/L. Effort: S (days), M (1–3 weeks), L (more than 3 weeks).

| Rank | Gap                                                                                          | Impact | Effort | Notes                                                      |
| ---- | -------------------------------------------------------------------------------------------- | ------ | ------ | ---------------------------------------------------------- |
| 1    | Orphaned UI: formula, waterfall, HTTP column, saved views, CSV import, schema archive, purge | H      | S      | Mount in `apps/web/src/app/app/page.tsx`. No backend work. |
| 2    | App shell: sidebar, grid-first layout, right rail for config                                 | H      | M      | Replace the stacked page.                                  |
| 3    | Agent surface: MCP server, CLI, in-app agent                                                 | H      | M      | No equivalent today.                                       |
| 4    | Column catalog, edit column, sample preview ("try on 5 rows")                                | H      | M      | Uses existing connector manifests.                         |
| 5    | Grid interaction: keyboard, header menus, hide/pin, cell detail with JSON-to-column          | H      | M      | Catch-up work.                                             |
| 6    | Connector breadth (email finders, verifiers, people/company data, sequencers)                | H      | M–L    | Clean-room only. Use our SDK.                              |
| 7    | AI providers: Anthropic, OpenRouter, local models                                            | H      | S–M    | Only OpenAI today.                                         |
| 8    | Live updates instead of polling                                                              | M      | M      | SSE from the outbox.                                       |
| 9    | "Only run if" condition and run-table (left to right)                                        | M      | S      | Domain policy exists for dependencies.                     |
| 10   | Workflow node kinds: AI, condition expression, HTTP, sub-workflow                            | M      | M      | Extend `workflow-policy.ts`.                               |
| 11   | Data-in paths: Google Sheets, Attio, unified "New table" chooser                             | M      | M      |                                                            |
| 12   | Table dedupe toggle and cross-table lookup                                                   | M      | S–M    |                                                            |
| 13   | Collaboration and share links                                                                | M      | L      | Removed by design in fork-first.                           |
| 14   | Desktop app and auto-update                                                                  | L      | M      | Self-host web is enough for now.                           |

## "100x" strategy

Catch-up work (gaps 1–5) makes us equal. The items below make us much better.
Each item uses a strength that GTM Grid does not have.

### 1. Safe agent control plane (MCP + CLI)

- **What:** an MCP server and a CLI over our domain layer. Every agent write
  goes through the same preview, digest, and ceiling path as the UI. The agent
  receives a preview with row count, request count, and token cost. The agent
  must quote the digest to start the run. The user can cancel from the grid.
  Schema changes use the archive preview, not delete.
- **Why 10x:** GTM Grid's agent gets a `confirm: true` flag and a credit
  estimate (`packages/mcp/src/index.ts:224-243,708-743`). Our agent cannot run
  a row set that differs from the preview, cannot exceed ceilings, and cannot
  destroy data. This makes unattended agents safe in production.
- **Effort:** M.
- **Touches:** new `packages/mcp/`, new `packages/cli/`; reuse
  `packages/db/src/bulk-runs.ts`, `packages/domain/src/bulk-run-policy.ts`,
  `packages/db/src/schema-lifecycle.ts`; add API tokens to
  `apps/web/src/lib/request-origin.ts`.

### 2. Adaptive N-provider waterfalls with measured hit rate and cost

- **What:** extend the two-provider waterfall to N providers. Record hit rate,
  latency, and cost per provider per workspace in the run ledger. Offer an
  "auto-order" mode that sorts providers by cost per verified hit. Show the
  numbers in the column header.
- **Why 10x:** GTM Grid has no waterfall at all. Clay-style waterfalls have a
  fixed order. Ours learns from the user's own data and their own keys.
- **Effort:** M.
- **Touches:** `packages/domain/src/waterfall-policy.ts`,
  `packages/db/src/sqlite/enrichments.ts`, `apps/web/src/app/app/waterfall-column-form.tsx`,
  optional `apps/analytics-projector/`.

### 3. Cell provenance and time travel

- **What:** a cell detail rail that shows each value's history: provider,
  connector version and digest, request id, cost, and timestamp. Add "diff
  since last run", "revert cell", and "revert run". Add a JSON-to-column
  action.
- **Why 10x:** GTM Grid has no cell history and no undo. We already store cell
  versions and run provenance (ADR 0021, ADR 0031). Users can audit and roll
  back paid enrichment.
- **Effort:** M.
- **Touches:** `packages/db/src/sqlite/grid.ts`, `packages/db/src/enrichments.ts`,
  new `apps/web/src/app/app/cell-detail-panel.tsx`.

### 4. Golden-row evaluations for AI columns

- **What:** let a user mark rows as ground truth. Before a bulk run, run the
  AI column on those rows with two prompts or models. Show accuracy, cost,
  and latency side by side. Block publish when accuracy drops.
- **Why 10x:** GTM Grid offers "Try rows" only
  (`packages/desktop/src/AddColumn.tsx:1141`). Evaluations turn prompt
  changes into a measured decision before money is spent.
- **Effort:** M.
- **Touches:** new `packages/domain/src/column-evaluation-policy.ts`,
  `packages/connectors/src/openai.ts` plus new provider adapters,
  `packages/db/src/bulk-runs.ts`.

### 5. Multi-provider and local-model AI, still account-free

- **What:** add Anthropic and OpenRouter adapters. Add an opt-in local model
  adapter (Ollama-compatible API) as an operator-approved egress exception.
- **Why 10x:** a user can enrich 100,000 rows at zero marginal cost, with no
  data leaving the machine, and with no account. GTM Grid needs an account
  and a Postgres backend (`README.md:3`).
- **Effort:** S–M.
- **Touches:** new `packages/connectors/src/anthropic.ts`,
  `packages/connectors/src/openrouter.ts`,
  `packages/connectors/src/local-model.ts`;
  `packages/connectors/src/guarded-egress.ts` for the explicit loopback
  exception.
- **Caution:** keep the private-network block as the default. Allow loopback
  only through an operator setting.

### 6. Spend budgets on the user's own keys

- **What:** per-workspace, per-provider daily and monthly budgets. The worker
  stops a run when a budget is reached. Show a spend meter per provider.
- **Why 10x:** GTM Grid meters its own cloud actions for billing
  (`README.md:287-294`). It does not protect the user's BYOK spend. Our
  ceilings already exist at deployment level (ADR 0009). Budgets make them
  user-visible.
- **Effort:** S–M.
- **Touches:** `packages/domain/src/bulk-run-policy.ts`,
  `packages/db/src/bulk-runs.ts`, `apps/workflow-worker/`.

### 7. Bidirectional CRM sync with a dry-run diff

- **What:** extend HubSpot to companies and deals, and add Attio and
  Salesforce. Before each writeback batch, show a field-level diff. Keep loop
  suppression and conditional triggers.
- **Why 10x:** GTM Grid CRM sync is pull-only
  (`packages/desktop/src/cloud/CrmSyncWizard.tsx:1-4`). Ours already writes
  back durably (ADR 0014, ADR 0027).
- **Effort:** M–L.
- **Touches:** `packages/connectors/src/hubspot.ts`, new
  `packages/connectors/src/attio.ts`, `packages/db/src/writebacks.ts`,
  `apps/web/src/app/app/writeback-panel.tsx`.

### 8. Signed connector marketplace with one-click install

- **What:** a public signed registry of community connectors, browsable in the
  app, with publisher identity, permissions (hosts), and revocation status on
  each card. Include an import tool that converts an OpenAPI operation to a
  connector manifest.
- **Why 10x:** GTM Grid connectors are unsigned JSON uploads. Ours are signed,
  sandboxed, host-pinned, and revocable. This closes the breadth gap without
  a trust trade-off.
- **Effort:** M–L.
- **Touches:** `packages/connector-sdk/`,
  `packages/connectors/src/sandbox-registry.ts`,
  `packages/connectors/src/registry-signing-policy.ts`,
  `apps/web/src/app/app/connector-trust-panel.tsx`, `docs/COMMUNITY_CONNECTORS.md`.

### 9. One-minute first enrichment

- **What:** `npx byok-grid` starts the app with a sample table. A keyless
  demo connector shows run status, waterfall, and cost preview before the
  user adds a key.
- **Why 10x:** GTM Grid needs Docker Postgres, three terminals, and sign-up to
  self-host (`README.md:22-75`). We need one process.
- **Effort:** S.
- **Touches:** root `package.json`, `apps/web/`, `packages/db/src/workspaces.ts`.

## Open questions and items not verified

- I did not run either app. GTM Grid in-app UI facts come from its source and
  from its own published screenshots (version `1.0.0-e2e`). Our UI facts come
  from source.
- The GTM Grid site says the desktop app is "Tauri v2". The source has an
  Electron shell (`packages/desktop/electron/main.ts`) and no `src-tauri`
  folder. The `/download` page says "SQLite engine", but `README.md:367-370`
  says the desktop has no local-only build. The shipped binary may differ from
  the repository.
- I did not count methods per competitor manifest. The method counts in this
  report come from the marketing page.
- I did not confirm whether GTM Grid hosted cloud runs column jobs on the
  server. `README.md:304-308` says execution stays local, but webhook and
  pipeline runs use Inngest in the cloud (`docs/pipelines.md`).
- I did not confirm why seven of our UI components are not mounted. Git
  history shows they were added in `a0ddc52` and never rendered by
  `page.tsx`. A decision record may exist outside the repository.
- The FSL licence question needs review by the project owner or counsel
  before any reuse of competitor material.
