# Brand story: BYOK Table


Based on: `landing/product.md`, `landing/features.md`, `landing/pages/homepage/brief.md`, `landing/research/icp.md`, `landing/competitors.md`, and `landing/proof/proof.md` (stage: `pre-launch`; no customer testimonials or analytics yet).

## One-liner

> Technical GTM builders either bleed money on credit-metered enrichment platforms or lose months maintaining fragile DIY scripts. BYOK Table gives you an MIT-licensed enrichment grid and visual workflow builder on your own API keys — so you own your entire GTM pipeline at raw provider cost.

## Character

- **Wants:** Own your enrichment pipeline at raw API cost — without credit anxiety or brittle glue code. (ICP: Impact, Pain, Decision; confirmed by founder)
- **Motive:** Control and autonomy are the main drivers; cutting out per-row markup and avoiding surprise credit burn are the permission slip. (ICP: Decision, Pain)
- **Who they become:** The GTM builder who owns their data pipeline end to end — shipping clean, multi-step enriched lists on demand without asking a vendor for credits or babysitting weekend scripts. (ICP: What changed, Impact)
- **The win:**
  - Running a multi-thousand-account waterfall cascade on Monday morning without calculating credit burn first or flinching when a filter changes. (ICP: Pain, Trigger moments)
  - Inspecting every row, fallback step, and error in one table instead of grepping terminal logs or spending the next quarter patching edge cases. (ICP: Pain, Decision)
  - Paying data and AI providers directly at raw API cost, with no middleman between your keys and your outbound engine. (ICP: What changed — "You cut out the middle man, this is significant.")

## Problem

- **Villain:** Rented, credit-metered middlemen and fragile DIY glue code — the forced tradeoff between paying a markup on every row (and losing budgets to accidental reruns) or maintaining brittle scripts with no visual way to inspect data. (Traced from ICP: top 3 pains — 22, 14, and 20 of 61 quotes)
- **External:** Per-row credit costs escalate fast as weekly volume scales into the thousands (22 of 61 quotes), accidental reruns wipe out monthly budgets (14 of 61 quotes), and switching to terminal scripts or generic automations leaves you with no reviewable table UI and months of edge-case maintenance (20 & 12 of 61 quotes). (ICP: Pain)
- **Internal:** Anxious watching credits dwindle on every test or dedupe tweak (*"We quickly used up all our credits inefficiently, and felt anxious watching the # of credits dwindle"* — Technical cofounder, ICP: Pain) and trapped between feeling boxed in by rented platforms or drowning in script upkeep.
- **Philosophical:** Builders shouldn't have to pay a middleman tax on their own API keys — or give up a visual table and workflow editor just to own their stack. (Agreed with founder)

## Guide

- **Empathy:** "One dedupe tweak shouldn't wipe out a month of credits — and escaping credit markup shouldn't trap you in terminal logs."
- **Authority:**
  - Entire repository is free and MIT-licensed, with zero platform credits, Actions, or billing walls (proof.md: claim 1).
  - Supports 2–10 provider waterfalls, 7 built-in connectors, OpenAPI/HTTPS lookup import, and a connector SDK on your own encrypted API keys (proof.md: claim 2).
  - Pairs an editable typed grid (up to 100 tables, 256 columns, 12 formula functions) with a React Flow visual workflow builder and durable run history (proof.md: claim 3).
  - Built-in safety controls — 5-row tests, bulk-run previews, draft workflow simulation, and per-provider request/token limits — plus a 15-tool MCP server and CLI (proof.md: claims 4 & 6).

## Plan

**Local in minutes**

1. Clone the repo and start locally on SQLite — no account, credit card, or Docker required. (features.md; product.md)
2. Drop in your own data and LLM API keys, import a CSV or connector source, and test your waterfall on 5 rows with bulk-run previews. (features.md)
3. Turn repeatable enrichments into versioned visual workflows — or drive the exact same workspace from your coding agent via MCP or the CLI. (features.md)

**Promises:**

| Objection | Promise | Source |
|---|---|---|
| "Building it myself means fixing edge cases all quarter" | Single-file SQLite default, durable background workers, retries, and full run/cell history out of the box | proof.md: claims 3, 4, 5 |
| "I don't want to wrestle with Docker and servers just to try it" | Runs locally with `npm install` and `npm run dev` — Docker Compose and Helm are optional | product.md: Offer; proof.md: claim 5 |
| "One bad click will burn through my provider budget" | 5-row tests, bulk-run previews, draft simulation (no provider calls), and per-provider request/token limits | proof.md: claim 4 |
| "What if a vendor changes pricing or locks me in?" | MIT-licensed across the entire repo; fork it, self-host it, and keep your keys encrypted on your own infra | product.md: Offer; proof.md: claim 1 |

## Calls to action

- **Direct:** "Clone on GitHub" → https://github.com/mherzog4/byok-grid (page brief)
- **Transitional:** "Quick start" → `#quick-start` (5-command local setup with built-in demo data & GTM template, no account required)

## Failure

- Another $2,000–$6,000/year spent on credit-metered seats and Actions before top-ups — even when you already brought your own API keys. (competitors.md: Doing nothing)
- Watching an accidental filter or dedupe change quietly burn through a month's budget with no preview or hard stop. (ICP: Trigger moments — $1,000 / 15k credits burned)
- Building a quick script in a weekend, then spending the next quarter patching retries, rate limits, and silent failures in terminal logs. (ICP: Pain — Q10, Q34)
- Rationing enrichment coverage or sending thinner outbound because every test run feels expensive. (competitors.md: Doing nothing)

## Success

- You import a fresh account list, preview the exact run scope, and cascade across your own data and LLM providers at raw API cost. (ICP: Impact, What changed)
- Every cell keeps its input, provider, output, and history — so you spot bad data or failed steps in seconds instead of digging through logs. (ICP: Pain, Decision)
- Your coding agent and your visual grid share the exact same tables, previews, and safety limits — no more choosing between terminal speed and visual review. (ICP: Pain — Q34)
- Your workflow is versioned, inspectable, and yours to fork forever — zero credit anxiety, zero vendor lock-in. (ICP: Impact, Decision)

## Transformation

| | From | To |
|---|---|---|
| **Who they are** | A builder renting credit-metered tables or babysitting brittle terminal scripts | A GTM engineer who owns their entire enrichment pipeline at raw API cost |
| **Have** | Escalating credit bills, opaque reruns, or scattered Python/Sheets glue code | A clean, reviewable enrichment pipeline you own, inspect, and extend at will |
| **Feel** | Anxious every time a table scales or a setting triggers a rerun | Calm, in control, and free to test and iterate without watching credits burn |
| **Average day** | Rationing credits, debugging silent script failures, or squinting at CSVs in a terminal | Previewing runs, cascading across direct APIs, and shipping enriched lists on demand |
| **How others see them** | Someone stuck paying middleman markups or fighting fragile internal hacks | The technical operator who ships reliable, high-signal GTM systems at a fraction of the cost |

## Segments

| Segment | Trigger | Want | Problem they feel most |
|---|---|---|---|
| Technical GTM engineers & DIY builders *(Primary)* | Weekly enrichment scales into thousands of accounts, or terminal/coding-agent scripts outgrow the CLI | Own the enrichment pipeline visually and programmatically at raw API cost | Credit markup at volume + lack of a reviewable grid/workflow UI over direct APIs |
| Solo founders & small-budget outbound operators *(Secondary)* | Starting cold outbound and realizing credit-metered platforms are overkill for their budget | Affordable enrichment with clear limits and low setup friction | Monthly subscription burn + fear of complex Docker/server setup |
| Agencies & multi-user RevOps teams *(Poorer fit today — be honest)* | High client volume makes credit bills painful | Shareable client workspaces and multi-CRM sync | Current single-user and HubSpot-only boundaries (do not oversell to this group) |

## Messaging pillars

| Pillar | Feature | Serves | Proof | Answers |
|---|---|---|---|---|
| **Your own keys, zero platform tax** | MIT-licensed repo, workspace-encrypted credentials, 7 built-in connectors + OpenAPI/HTTPS/SDK/Wasm | Own pipeline at raw API cost | proof.md: claims 1 & 2 | "Won't I still pay credit markups or get locked in?" |
| **Preview before you spend** | 5-row tests, bulk-run previews, draft workflow simulation, per-provider request/token limits, cell & run history | Eliminate credit-burn anxiety | proof.md: claim 4 | "What if one bad setting burns my budget?" |
| **The table and the workflow, together** | Editable typed grid (TanStack Virtual, 12 formulas, 2–10 provider waterfalls) + React Flow visual workflows | Replace fragile scripts & terminal-only lists | proof.md: claim 3 | "Will I spend the next quarter fixing DIY edge cases?" |
| **Local in minutes, built for agents** | Single-file SQLite default (Docker optional), 15-tool MCP server + CLI sharing UI previews & limits | Fast adoption for technical GTM builders | proof.md: claims 5 & 6 | "Self-hosting takes too much DevOps / doesn't fit my agent workflow" |

## Voice

- **Tone:** Direct, technical, honest.
- **Words to use:** "your own API keys" (ICP: 0/61 used bare "BYOK"), "waterfall enrichment" (ICP), "raw API cost" (ICP), "credit markup" (ICP), "MIT-licensed" (competitors.md), "forkable" (product.md), "SQLite-first" (product.md), "preview before you run" (features.md).
- **Words to avoid:** "revolutionary / AI-powered / all-in-one GTM OS" (what everyone already claims), "collaborative tables" (false — app is single-user), "dollar spend caps" (code caps requests & tokens, not dollars), "fastest / 10x faster" (no published benchmark yet), bare "BYOK" without explaining "your own API keys".
- **Headline patterns:**
  1. Direct contrast (ownership over markup): "Run enrichment waterfalls on your own API keys — with zero platform credits."
  2. Mechanism + safety (kill the credit-burn fear): "Preview every bulk run. Cap every provider. Pay only your APIs."
  3. Builder identity (grid + workflow + code): "An MIT-licensed enrichment grid and visual workflow builder you actually own."

## Gaps

- **No BYOK Table customer testimonials yet (`pre-launch`):** Authority relies on verified codebase facts, MIT license, and built-in safety controls. Add real user quotes after initial GitHub adoption.
- **Live product visuals pending Step 11 (`lp-visuals`):** Pillars 2 & 3 will be much stronger with real screenshots or interactive views of the grid, 2–10 provider waterfall, React Flow canvas, and bulk-run preview.
