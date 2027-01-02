# Proof library: BYOK Table

Based on: `landing/product.md`, `landing/features.md` (verified against `mherzog4/byok-grid` `main` at `5102a69` on 2027-01-01), `landing/competitors.md`, `landing/research/icp.md`, and public competitor pricing/reviews collected 2027-01-01. Stage: `pre-launch` (no customer survey, testimonials, or analytics yet).

## Claims

| # | Claim | Proof | Status |
|---|---|---|---|
| 1 | Free, MIT-licensed, and forkable with zero platform credits or Actions | Root & package MIT `LICENSE` files (`https://github.com/mherzog4/byok-grid/blob/main/LICENSE`, commit `5102a69`, 2027-01-01); zero billing or platform-credit code in repo | found |
| 2 | Runs on your own API keys with 2–10 provider waterfalls, 7 built-in connectors, and OpenAPI/HTTPS + SDK/Wasm extensibility | Verified in `landing/features.md` (`mherzog4/byok-grid` `5102a69`, 2027-01-01): Hunter, HubSpot, OpenAI, Anthropic, OpenRouter, generic HTTPS API, Demo data, optional local model, OpenAPI lookup import, connector SDK, optional Rust/Wasmtime runner | found (visual proof needed in Step 11) |
| 3 | Visual React Flow workflow builder paired with an editable typed grid | Verified in `apps/web` (`mherzog4/byok-grid` `5102a69`, 2027-01-01): TanStack Virtual grid (up to 100 tables/workspace, 256 cols/table, 5 input types, 12 formula functions) + React Flow editor (5 node types, immutable published versions) | found (visual proof needed in Step 11) |
| 4 | Built-in cost & run safety: 5-row tests, bulk-run previews, draft workflow simulation, durable run history, and per-provider request/token limits | Verified in `landing/features.md` (`mherzog4/byok-grid` `5102a69`, 2027-01-01): sample runs, bulk-run previews, cancellation, "Only run if" conditions, draft simulation up to 20 sample rows without provider calls, durable run/step/cell history, per-provider daily/monthly request & token limits | found (toned down from dollar caps to request/token limits) |
| 5 | Runs locally in minutes on a single SQLite file with no account or Docker required (plus optional Docker Compose, Helm, Hatchet, ClickHouse) | Verified ADR-0035, `npm run db:migrate && npm run dev`, `deploy/` Docker Compose & Helm manifests, no login wall (`mherzog4/byok-grid` `5102a69`, 2027-01-01) | found |
| 6 | Agent-ready via a 15-tool MCP server and CLI that respect the same previews and limits as the UI | Verified `apps/mcp` (15 tools) + CLI in `landing/features.md` (`mherzog4/byok-grid` `5102a69`, 2027-01-01) | found |

- **Toned down:** "Highly performant and scalable" → state concrete verified architecture (virtualized TanStack grid, SQLite-first with durable Node workers, optional Hatchet/ClickHouse/Airbyte adapters) instead of speed claims (no published throughput benchmark yet).
- **Toned down:** "Usage budgets / spend caps" → "per-provider request & token limits" (code caps requests and tokens, not dollar amounts directly).
- **Cut:** "Collaborative tables" from current `apps/marketing` (app is single-user with no built-in login).

## Testimonials

No BYOK Table customer testimonials yet (`pre-launch`). Do not use placeholder quotes or competitor customer quotes as testimonials.

Tips for collecting first testimonials once users clone from GitHub:
- Ask right after a user runs their first real enrichment waterfall or publishes a workflow.
- Ask "What were you doing before?" and "What changed?" plus explicit permission ("Can we quote you with your name/role on the site?").

## Numbers

| Number | What it counts | Source | Date |
|---|---|---|---|
| 7 | Default built-in connectors (Hunter, HubSpot, OpenAI, Anthropic, OpenRouter, generic HTTPS API, Demo data) | `landing/features.md` (`mherzog4/byok-grid` `5102a69`) | 2027-01-01 |
| 2–10 | Providers supported per enrichment waterfall | `landing/features.md` (`mherzog4/byok-grid` `5102a69`) | 2027-01-01 |
| 15 | Tools exposed by the built-in MCP server | `landing/features.md` (`mherzog4/byok-grid` `5102a69`) | 2027-01-01 |
| 12 | Built-in formula functions in grid cells | `landing/features.md` (`mherzog4/byok-grid` `5102a69`) | 2027-01-01 |
| 5 | React Flow workflow node types | `landing/features.md` (`mherzog4/byok-grid` `5102a69`) | 2027-01-01 |
| 100 / 256 | Max tables per workspace / max columns per table | `landing/features.md` (`mherzog4/byok-grid` `5102a69`) | 2027-01-01 |

## Founder story

- **Background:** Built by Matt Herzog (`https://github.com/mherzog4`, `https://mattherzog.xyz`), Applied AI & GTM Engineer.
- **Why I built it:** (optional — Matt chose to keep the page product-led for now)

## Numbers about the problem

- Clay Launch list price: $167/mo billed annually ($2,004/yr) or $185/mo monthly ($2,220/yr); Clay Growth: $446/mo annually ($5,352/yr) or $495/mo monthly ($5,940/yr), before top-ups, and using your own API keys still consumes Clay Actions (`https://www.clay.com/pricing`, 2027-01-01).
- Cargo Growth list price: $1,000/mo or $10,000/yr (`https://www.getcargo.io/pricing`, 2027-01-01).
- Public Clay user reports cite $1,000 in credits burned from one unexpected dedupe rerun (G2 review, `public-quotes.md` Q36) and 15,000 credits spent after own AI keys were switched to platform credits (Trustpilot review, `public-quotes.md` Q46).

## Risk reversal

Free forever under the MIT license, self-hosted on your own machine or infra, no account or credit card required, includes a demo-data quickstart and GTM template, and your provider keys stay workspace-encrypted on your own infrastructure (`landing/product.md`).

## Logos

None yet (`pre-launch`). Do not show fake customer logos.

## Screenshots

| File | What it shows | Claim |
|---|---|---|
| (pending Step 11 `lp-visuals`) | Enrichment grid + 2–10 provider waterfall + React Flow workflow builder + bulk-run preview & request/token limits | 2, 3, 4 |

## Missing

- Real user testimonials (collect after launch/first GitHub users).
- Live product screenshots / interactive preview visuals of the grid, waterfall, workflow canvas, and run preview (to be captured or built cleanly in Step 11 `lp-visuals`).
- Optional throughput benchmark if we ever want to add specific rows/sec speed numbers.
