# Prototype: homepage


Based on: `landing/product.md`, `landing/features.md`, `landing/story.md`, `landing/research/icp.md`, `landing/seo-brief.md`, `landing/proof/proof.md`, `landing/competitors.md`, `landing/pages/homepage/brief.md`, and `landing/pages/homepage/openings/product.md`. Real product screenshots are still missing.

- **Title tag:** Open-Source Clay Alternative on Your API Keys | BYOK Table
- **Meta description:** BYOK Table is a free, MIT-licensed Clay alternative for data enrichment. Build waterfalls and visual workflows, preview runs, and pay only your API providers.
- **URL:** /byok-grid

## Page strategy

- **For:** GTM engineers, RevOps builders, and technical founders/growth operators running outbound and enrichment workflows
- **Want:** Own your enrichment pipeline at raw API cost, without credit anxiety or brittle glue code
- **Main action:** Clone / star on GitHub, button "Clone on GitHub" → https://github.com/mherzog4/byok-grid
- **Visitors know:** solution-aware
- **Primary keyword:** clay alternative
- **Lead:** product-led

## Page plan

- **Chapters:** 01 Typed cells, multiple tables, formulas, saved views, cell history, waterfalls, built-in connectors, HTTPS lookups and OpenAPI import → TODO; 02 Run one cell, a sample, or many rows, conditional and automatic enrichment, simulation, budgets and ceilings → TODO; 03 React Flow editor, drafts and published versions, durable runs, signed webhooks, scheduled sources, HubSpot sync → TODO; 04 SQLite by default, local Node.js, optional deployment, MIT license, connector SDK, community connectors, MCP server, CLI → TODO
- **Promises:** MIT-licensed and forkable (`features.md`: MIT license); Zero platform credits or Actions (`proof.md`: claim 1); No account or Docker required (`features.md`: local workspace without an account, local Node.js); Keys encrypted per workspace (`features.md`: encrypted credentials)
- **Left out:** Trust line: no ratings or customer logos yet; the dated numbers in `proof.md` are feature counts already covered in Features
- **Left out:** Showcase: `proof.md` has no customer output or real product screenshots yet
- **Left out:** Numbers: the dated figures in `proof.md` are feature counts already listed in Features; there are no usage or customer figures yet
- **Left out:** Testimonials and customer logos: pre-launch, and `proof.md` has no customer testimonials or logos
- **Added:** none

---

## 1. Nav

**Body:** "BYOK Table · How it works (#quick-start) · Features (#features) · Pricing (#pricing) · FAQ (#faq)"

**CTA Primary:** `Clone on GitHub` → https://github.com/mherzog4/byok-grid

---

## 2. Hero
<!-- Layout: centered -->

**Headline:** "The open-source Clay alternative"
**Subhead:** "BYOK Table gives technical GTM engineers an editable grid for enriching account lists and a visual builder for GTM workflows. Fork it to change how it works. You host it yourself, and your data and AI providers bill you directly."
**Checklist:**
- ✓ Waterfall enrichment across your own data providers
- ✓ Preview bulk runs before they call your providers
- ✓ Use the same tables in the grid, the CLI, and your coding agent

**CTA Primary:** `Clone on GitHub` → https://github.com/mherzog4/byok-grid
**Next to the button:** "MIT-licensed. Try it with demo data, no account needed."
**CTA Secondary:** `Quick start` → #quick-start

> **Visual:** Editable enrichment grid with company data and waterfall results
<!-- TODO: needs screen of the editable enrichment grid with demo company data and waterfall results, for the hero -->

---

## 6. How it works
<!-- Layout: cards -->
<!-- Anchor: #quick-start -->

**Headline:** "Try the demo, then enrich your own accounts"

### Step 1: Clone it and start with demo data
**Body:** "Run `npm install` and `npm run quickstart`. BYOK Table starts the app and worker on a local SQLite file and adds five sample rows. The demo connector needs no API key."

> **Visual:** Local grid showing quickstart demo company rows
<!-- TODO: needs screen of the quickstart grid with demo data -->

### Step 2: Bring your list and your keys
**Body:** "Import a CSV or sync HubSpot contacts, then add your own API keys. Set up a waterfall column and arrange your providers in the order each row should try them."

> **Visual:** Waterfall column with ordered providers and credentials
<!-- TODO: needs screen of the waterfall configuration with ordered providers -->

### Step 3: Preview before you run
**Body:** "Test the enrichment on 5 rows and check the results. Then preview a bulk run over selected rows or a saved view, and confirm it when you're ready."

> **Visual:** Bulk-run preview with selected rows to confirm
<!-- TODO: needs screen of the bulk-run preview before confirmation -->

### Step 4: Publish a workflow
**Body:** "Connect a table-row trigger to enrichments, filters, and webhooks on the React Flow canvas. Once you've simulated the draft, publish it and inspect each run there."

> **Visual:** Published React Flow workflow with connected nodes
<!-- TODO: needs screen of a published React Flow workflow -->

---

## 7. Promise strip
<!-- Layout: cards -->

### MIT-licensed and forkable
**Body:** "Fork the whole repository and modify it as you like."

### Zero platform credits or Actions
**Body:** "BYOK Table has no usage billing. Your API providers bill you directly."

### No account or Docker required
**Body:** "Runs locally with Node.js and a single SQLite file."

### Keys encrypted per workspace
**Body:** "Provider credentials stay encrypted on the machine or server where you host BYOK Table."

---

## 8. Features
<!-- Layout: chapters -->
<!-- Anchor: #features -->

**Headline:** "Replace the enrichment scripts, keep your own APIs"

### 01 · An editable grid for everything your APIs return
**Feature:** Enrichment Grid & Waterfalls
**Subhead:** "Edit typed cells directly in the virtualized grid: text, numbers, booleans, timestamps, and JSON. Keep up to 100 tables per workspace and 256 columns per table."
**Points:**
- **Waterfalls:** Each row tries 2 to 10 HTTP providers in your order and stops at the first match. You can compare provider hit rates and, after 20 attempts per provider, get a suggested order.
- **Built-in connectors:** Start with seven: Hunter, HubSpot, OpenAI, Anthropic, OpenRouter, a generic HTTPS API connector, and Demo data. Add another provider with an HTTPS lookup or prefill one from an OpenAPI document.
- **Formulas:** Combine columns and pull values out of JSON with 12 formula functions. Dependent formulas recompute when their inputs change.
- **Saved views:** Filter and sort rows into a view, then enrich only that view or export it to CSV.
- **Cell history:** See earlier runs of an enrichment cell with their tokens, latency, and errors. If a rerun made things worse, restore a previous successful value.

> **Visual:** Grid beside waterfall settings and cell history
<!-- TODO: needs screen of the enrichment grid with waterfall settings and an open cell history panel -->

### 02 · Preview before you spend
**Feature:** Preview Before You Spend
**Subhead:** "Enrichment runs manually by default. You can opt in to rerun it when input columns change."
**Points:**
- **Run one cell, a sample, or many rows:** Test 5 rows first, then preview a bulk run over selected rows or a saved view. You can cancel any remaining work after the run starts.
- **'Only run if' conditions:** Skip rows before any provider call, for example rows with an empty domain.
- **Simulation:** Run a draft workflow on up to 20 sample rows, with synthetic enrichment outputs if you want. Simulation makes zero provider calls and sends no webhooks.
- **Budgets and ceilings:** Set daily or monthly request and token limits for each provider. The worker checks them before calling that provider.

> **Visual:** Bulk-run preview and per-provider usage limits
<!-- TODO: needs screen of a bulk-run preview with per-provider request and token limits -->

### 03 · Draw the workflow, then inspect every run
**Feature:** Visual Workflows & Durable Runs
**Subhead:** "Build workflows in the React Flow editor with five node types: table-row triggers, column enrichments, filters, table writes, and webhooks."
**Points:**
- **Drafts and published versions:** Save an unfinished draft and come back to it later. You'll see any validation errors before publishing, and each published version is immutable.
- **Durable runs:** A TypeScript worker records every run and step in SQLite and retries steps. This history survives restarts, and you can overlay a past run on the canvas to inspect it.
- **Scheduled sources and HubSpot sync:** Pull HTTPS JSON data on a schedule or sync changed HubSpot contacts. Preview which HubSpot properties will change before writing columns back.
- **Signed webhooks:** Send a row to your own endpoint manually or once it settles, and review delivery and retry history.

> **Visual:** React Flow canvas with a past run overlaid
<!-- TODO: needs screen of the React Flow workflow editor showing a completed run overlaid on the canvas -->

### 04 · One SQLite file, and you can fork all of it
**Feature:** Local-First, Forkable & Agent-Ready
**Subhead:** "By default, you store your tables, workflows, credentials, and run history in a single local SQLite file. You can run it without creating an account, installing Docker, or setting up a separate database server."
**Points:**
- **Optional deployment:** If you need a different setup, run the app and worker with Docker Compose or install the Helm chart on Kubernetes. You can also add Hatchet for scheduling, ClickHouse for analytics, and the Airbyte destination for importing data.
- **Connector SDK:** Write your own connector with typed inputs, outputs, and credentials. Optionally run signed community connectors in the isolated Rust/Wasmtime runner.
- **MCP server and CLI:** Your coding agent gets 15 MCP tools to read rows, run enrichment, and check usage. The CLI also shows a preview and asks before starting an enrichment run. An agent must confirm the previewed rows before a bulk run, and it's subject to the same request and token limits as the UI.

> **Visual:** Local workspace tables alongside CLI run preview
<!-- TODO: needs screen of the local single-user workspace with a CLI or MCP bulk-run preview -->

**CTA Primary:** `Clone on GitHub` → https://github.com/mherzog4/byok-grid
**Next to the button:** "Start with the demo data. Add your keys when you're ready."
**CTA Secondary:** `Quick start` → #quick-start

---

## 11. Comparison
<!-- Layout: table -->

**Headline:** "How it compares with your own enrichment scripts"
**Subhead:** "In either case, you pay your providers directly. BYOK Table comes with the table and workflow tools already written."

**Row:** Reviewing results
**With BYOK Table:** Edit rows in a typed grid, save filtered views, and open any enriched cell's history.
**Without:** Reviewing DIY results usually means opening CSVs, searching terminal logs, or building an interface yourself.

**Row:** Provider fallbacks and retries
**With BYOK Table:** Waterfalls move to the next provider on no match and retry the current one when rate limited.
**Without:** You write and maintain the fallback order, rate-limit handling, and retry logic yourself.

**Row:** Testing and controlling usage
**With BYOK Table:** Test a sample, preview bulk runs, simulate workflows, and set request and token limits per provider.
**Without:** You add a dry-run mode and limits to your own scripts. On credit-metered enrichment platforms, an unexpected rerun can burn through your platform credits.

**Row:** Interruptions
**With BYOK Table:** Background workers record enrichment, imports, and workflow steps in SQLite. Those records survive restarts.
**Without:** You have to save progress yourself if you want a script to recover after a crash.

**Row:** Recurring workflows
**With BYOK Table:** Edit the flow visually, publish immutable versions, and inspect runs step by step.
**Without:** You maintain a separate workflow script or move the workflow into a general automation tool.

**Body:** "BYOK Table supplies no data of its own. A hosted enrichment platform may suit you better if you need bundled data under one contract or shared workspaces for a team."

---

## 13. Pricing
<!-- Layout: single-card -->
<!-- Anchor: #pricing -->

**Headline:** "Free software with no markup on your API calls"

### BYOK Table
**Price:** Free forever, under the MIT license

- The full application, including workflows, the MCP server, the CLI, and the connector SDK
- No platform credits, Actions, or per-row markup
- You pay each data and AI provider directly at raw API cost, plus any infrastructure costs if you host BYOK Table on a server
- Single-user workspace; HubSpot contacts are the only native CRM integration

**CTA Primary:** `Clone on GitHub` → https://github.com/mherzog4/byok-grid
**Next to the button:** "No credit card or account required."
**CTA Secondary:** `Quick start` → #quick-start

---

## 14. FAQ
<!-- Layout: accordion -->
<!-- Anchor: #faq -->

**Headline:** "Frequently asked questions"

### What is waterfall enrichment, and how does it work?

Waterfall enrichment tries your data providers in the order you choose and stops at the first match. In BYOK Table, a waterfall chains 2 to 10 HTTP providers. If a provider finds no match, the next one runs. Rate limits retry the current provider, while invalid input or provider errors stop the run. You can see each provider's hit rate and reorder providers for future runs.

### How much does it cost if I use my own API keys, and do I need separate accounts with each data provider?

BYOK Table is free, and you pay your data and AI providers directly at their own rates. You need an account and credentials for each provider you want to use, since no provider data is bundled. BYOK Table adds no platform credits, Actions, or per-row markup. You can start with the built-in demo data before adding any keys.

### How can I keep an accidental re-run from burning through my budget?

Enrichment runs manually unless you opt in to reruns when input columns change. Test on 5 rows, preview bulk runs, and use 'Only run if' conditions to skip rows before any provider call. Set daily or monthly request and token limits for each provider; these limit usage counts, not dollar amounts. You can also cancel remaining work during a run.

### Do I need Docker or a server to run it myself?

No. Run BYOK Table on your own computer with Node.js 24.19 and npm 12. After cloning, `npm install` and `npm run quickstart` start the app and worker, create a local SQLite database, and add demo data. You don't need an account. Docker Compose and a Kubernetes Helm chart are optional if you want to host it elsewhere.

### Why use this instead of building and maintaining my own enrichment scripts?

BYOK Table already includes an editable grid, waterfall retries, and a visual workflow editor, so you don't have to write or maintain those yourself. Workers record runs in SQLite and the run history survives restarts, so you can inspect a failed cell instead of searching terminal logs. It's MIT-licensed, and your coding agent can still work with the same tables through MCP or the CLI.

### Can it handle thousands of accounts in one run?

BYOK Table runs bulk enrichment through background workers and imports CSV files up to 50 MiB. The grid loads rows a page at a time. There are no published throughput benchmarks yet, so start with a sample before running a large account list, and account for your providers' rate limits and any request and token limits you've set.

### Can I fork and modify it, and am I locked in to any provider?

Yes, you can fork and modify the whole repository under the MIT license. BYOK Table doesn't require a particular data or AI provider. You choose which credentials to add and can revoke them, connect another HTTPS JSON endpoint, or write a connector with the SDK. Your data stays in your SQLite database, and you can export any table or saved view to CSV.

### Can my team share it, and which CRMs does it work with?

BYOK Table is a single-user workspace with no built-in sign-in or multi-user accounts, so it isn't designed for team sharing. HubSpot contacts are the only native CRM integration: you can sync contacts and write mapped columns back. For other systems, use HTTPS lookups, signed webhooks, the push ingestion endpoint, or the optional Airbyte destination.

---

## 15. Final CTA
<!-- Layout: banner -->

**Headline:** "Run your first enrichment on your own computer"
**Body:** "Clone BYOK Table and try the five demo rows. When you're ready, add your API keys and import your own accounts."

**CTA Primary:** `Clone on GitHub` → https://github.com/mherzog4/byok-grid
**Next to the button:** "Free and MIT-licensed. No account needed."
**CTA Secondary:** `Quick start` → #quick-start

> **Visual:** Published workflow beside its enriched company table
<!-- TODO: needs screen of an enriched company table and its published workflow, for the final CTA -->

---

## 16. Footer

**Body:** "BYOK Table · Built by [Matt Herzog](https://mattherzog.xyz) · [Quick start](#quick-start) · [GitHub repository](https://github.com/mherzog4/byok-grid) · [Documentation](https://github.com/mherzog4/byok-grid#readme) · [MIT License](https://github.com/mherzog4/byok-grid/blob/main/LICENSE) · [Security](https://github.com/mherzog4/byok-grid/blob/main/SECURITY.md)"
