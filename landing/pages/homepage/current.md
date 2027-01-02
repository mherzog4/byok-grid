# Current page: homepage

- **URL:** https://byok-grid.vercel.app
- **Captured:** 2027-01-01
- **Title tag:** BYOK Table — Own the data. Bring the keys.
- **Meta description:** An open-source, SQLite-first enrichment grid with visual node workflows and provider keys you control.

## Nav

BYOK Table, Product, Open source, Docs, View on GitHub

## 1. Hero

Open source · Bring your own keys

Enrich data.
Own the workflow.

A forkable enrichment grid with visual node workflows. Run APIs, formulas, and LLMs using provider keys you control—on infrastructure you control.

No per-row markup. No locked-in API keys.

- **CTA:** "Clone on GitHub" → https://github.com/mherzog4/byok-grid
- **CTA:** "See how it works" → #quick-start
- **Visual:** Mock browser window titled "Companies / Qualified accounts" with "Live" pill, tabs ("Grid", "Workflow", button "Run 24 rows"), a 4-row sample enrichment table (Northstar, Paper Street, Acme Systems, Globex with columns Company, Domain, ICP score, Contact, and "+ Add row"), and a side panel ("Published workflow") showing 3 connected nodes: 01 New row (Table trigger) → 02 Enrich company (HTTPS · your key) → 03 Score fit (OpenAI · your key).

## 2. Core technology

Interface: Next.js
Source of truth: SQLite
Workflow runtime: Node.js
License: MIT

- **Visual:** Horizontal 4-column tech stack strip.

## 3. Features

The product

The table and the workflow belong together.

Start with rows. Add enrichment columns. Turn repeatable logic into a workflow you can inspect, version, and fork.

### 01 — A grid that remembers the work

Tag: Collaborative tables

Edit typed cells, run enrichments by row or column, and keep the input, provider, result, and execution state together.

### 02 — Workflows you can see

Tag: Visual orchestration

Connect typed nodes, publish immutable versions, branch on results, and inspect every durable run without hiding logic in a black box.

### 03 — Provider keys stay yours

Tag: BYOK execution

Credentials are encrypted per workspace, resolved just in time by Node.js workers, and constrained to each connector’s known hosts.

## 4. Open source

Fork-first by design

Your deployment is the product—not our hosted account.

The useful path starts with a local SQLite file and ordinary npm commands. Add durable scheduling or external analytics only when your deployment actually needs them.

- **CTA:** "Read the open-source license" → https://github.com/mherzog4/byok-grid/blob/main/LICENSE

### Required — Next.js + SQLite + Node workers

The complete core path for grid authoring, BYOK connectors, and visual workflows.

### Optional — Hatchet, Airbyte, ClickHouse

Adapters and operational upgrades—not prerequisites for cloning or evaluating the product.

### Yours — Data, keys, connectors, deployment

Fork the code, define provider actions, and choose the infrastructure that fits.

## 5. Quick start

Local in minutes

Clone it. Add one local key. Start building.

Docker is optional for the first run. The web app, grid, and visual workflow authoring use the local SQLite database. No account or sign-in flow stands between you and the workspace.

- **CTA:** "Open the complete setup guide →" → https://github.com/mherzog4/byok-grid#readme
- **Visual:** Terminal block showing:
  `$ git clone https://github.com/mherzog4/byok-grid.git`
  `$ cd byok-grid`
  `$ cp .env.example .env`
  `$ npm install`
  `$ npm run db:migrate && npm run dev`

## 6. Final CTA

Build in the open

Bring the keys. Keep the workflow.

- **CTA:** "Explore the repository" → https://github.com/mherzog4/byok-grid

## Footer

BYOK Table, Open-source enrichment workflows. Built to be forked., GitHub, Docs, License
