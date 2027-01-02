# Ideal Customer Profile: BYOK Table

Based on: 61 public quotes from 58 distinct accounts/reviewers (Reddit 21, Hacker News 13, G2 11, Trustpilot 7, X 7, Capterra 2) collected 2027-01-01 from users of Clay.com and adjacent tools; no BYOK Table customer survey or analytics yet.

## Primary ICP

| | |
|---|---|
| **Who** | Technical GTM engineers and DIY builders who run multi-step enrichment waterfalls and outbound workflows using their own API keys (16 of 61 public quotes). |
| **Situation** | Already using Clay, Python scripts, n8n, Google Sheets, or coding agents like Claude Code/Codex to source, enrich, score, and route leads across multiple data and LLM APIs (20 of 61 public quotes). |
| **Main pains** | Per-row credit costs escalate fast at thousands of rows per week (22 of 61 quotes); accidental re-runs or opaque billing burn credits unexpectedly (14 of 61 quotes); terminal scripts and n8n hacks are hard to inspect, review in a table, and maintain over time (20 & 12 of 61 quotes). |
| **Trigger moments** | Monthly credit bill spikes as account volume scales into the thousands; an accidental workbook re-run wipes out credits; or terminal/n8n scripts break on edge cases and become painful to maintain (22, 14, and 12 of 61 quotes). |
| **How they decide** | Self-serve and fast: inspect the GitHub repo, check license and architecture, clone and run locally with one API key to test a real table before committing (assumption, aligned with developer/OSS buying behavior). |

## Segments

### Technical GTM engineers & DIY builders (Primary)
- **Who:** Engineers, GTM builders, and technical operators who already call data/LLM APIs directly or build workflows in n8n, Python, or Claude Code (16 of 61 public quotes — largest identified segment).
- **Trigger:** Scaling enrichment volume into thousands of accounts/week where Clay credit markups hurt, or hitting the review/workflow ceiling of pure terminal scripts.
- **Main pain:** Wants spreadsheet-style visibility and durable waterfall workflows without paying credit markups or maintaining fragile homegrown glue code.
- **Where they come from:** LinkedIn/X GTM engineering posts, Hacker News, Reddit (`r/coldemail`, `r/sales`, `r/n8n`), and `mattherzog.xyz` (assumption).

### Solo founders & small-budget outbound operators (Secondary)
- **Who:** Bootstrapped founders and solo sellers running cold outbound who find Clay overkill and too expensive for their budget (7 of 61 public quotes).
- **Trigger:** Starting cold outbound or hitting the end of a Clay starter plan and realizing they cannot justify monthly credit pricing.
- **Main pain:** Needs affordable enrichment with clear spending limits, but is nervous about Docker/server setup and managing multiple provider accounts.
- **Where they come from:** Organic search ("open source Clay alternative") and indie/founder communities (assumption).

### Agencies & multi-user RevOps teams (Poorer fit today)
- **Who:** Outbound agencies and RevOps managers who run high-volume enrichment and need to share tables or hand workflows to clients and teammates (11 of 61 public quotes: 5 agency, 6 RevOps/team).
- **Trigger:** High client volume makes Clay credit costs painful.
- **Main pain:** Needs multi-user collaboration, client handoff, and often Salesforce sync — which conflict with BYOK Table's current single-user and HubSpot-only design (public quotes + repo facts).
- **Where they come from:** RevOps/agency communities and LinkedIn (assumption).

## SPICED

### Situation
- Running multi-step enrichment waterfalls (emails, tech stack, job postings, LLM scoring) on hundreds to thousands of accounts per week (public quotes).
- Frequently combine or switch between Clay, n8n, Python scripts, Google Sheets, Notion, and Claude Code/Codex (20 of 61 public quotes).
- Often keep Clay for hard AI research while trying to move high-volume routine waterfalls to direct APIs (public quotes).

### Pain
- **Credit costs grow faster than volume (22 of 61):** "It works great for testing, but as we scale our account volume into the thousands per week, the credit cost for multi-step fallback cascades is getting absurd." (Enrichment operator scaling account volume)
- **Unexpected credit burn and opaque runs (14 of 61):** "changing a dedupe setting re-ran the entire workbook and blew through our entire month’s credits ($1000 in credits burned) with no clear warning." (Former Clay user at a mid-market software company)
- **Terminal & DIY scripts lack a reviewable grid/workflow UI (20 of 61):** "I build most outbound lists within claude/codex these days but working directly in the terminal limited my ability to review the data or build workflows." (Builder of a local GTM tool)
- **DIY maintenance burden (12 of 61):** "You can build something impressive in a weekend and then spend the next quarter fixing edge cases." (Sales operations tool user)

### Impact
- Cutting out credit markups lets operators pay providers directly at raw API cost ("You cut out the middle man, this is significant." — public quotes).
- Previewing bulk runs, simulating draft workflows, and setting per-provider budgets prevent four-figure accidental credit burn ($1,000 / 15k credits lost in cited reviews).
- Keeping a visual table + durable workflow history + MCP/CLI lets technical builders review rows without giving up code/agent speed.

### Critical Event
- Scaling weekly enrichment into the thousands of accounts and seeing credit bills spike (22 of 61 quotes).
- Suffering an accidental full-table re-run or surprise credit charge (14 of 61 quotes).
- Outgrowing brittle Python/n8n/terminal scripts that break on retries and edge cases (12 & 20 of 61 quotes).

### Decision
- **How they decide:** Read the repo and architecture, verify what is built-in vs. bring-your-own, clone locally with SQLite (no account wall), and test a real enrichment waterfall on a small batch of rows (assumption).
- **What they decide on:** (1) True direct API key usage with zero per-row markup, (2) Predictable cost controls (previews, dry-run simulation, usage budgets), (3) Low setup/maintenance friction (local Node.js + SQLite, durable retries/run history), (4) Connector extensibility (built-ins + custom HTTPS/OpenAPI + MCP/CLI), (5) Honest boundaries (MIT license, single-user, HubSpot-only CRM).

## Objections

| Objection | What answers it |
|---|---|
| "You can build something impressive in a weekend and then spend the next quarter fixing edge cases." (Maintenance burden) | Single-file SQLite default, local Node.js quickstart (Docker optional), durable run history, retries, and immutable published workflow versions. |
| "Clay connects many providers that each have licenses starting around $100-150/mo... users would still have to purchase subscriptions individually." (Provider sprawl) | Be honest that you bring your own provider accounts; highlight 7 built-in connectors + OpenAPI/HTTPS lookup import + connector SDK so you only pay for the exact providers you use. |
| "dealing with Docker, keeping the server updated, and configuring a proper production environment can be a real hurdle" (Self-hosting complexity) | Runs locally with `npm install` + `npm run dev` on SQLite with no Docker required; Docker Compose and Helm are optional when you want them. |
| "Enriching 1,000 accounts at once also seems to cause Clay to break." / skepticism of OSS scale | Durable background workers, bulk-run previews, conditional/auto runs, and optional Hatchet/ClickHouse upgrades — avoid unbenchmarked speed claims until benchmarked. |

## Fit signals

| Good fit | Poor fit |
|---|---|
| Technical GTM engineer, founder, or builder comfortable cloning a repo and bringing their own API keys | Non-technical team wanting a zero-setup hosted SaaS with bundled data subscriptions |
| Runs high-volume or repeatable waterfalls where Clay credit markup hurts | Needs multi-user real-time collaboration or client workspace handoff today |
| Already uses OpenAI/Anthropic/OpenRouter, Hunter, HubSpot, or custom HTTPS/OpenAPI endpoints | Requires native Salesforce CRM sync out of the box |
| Wants MCP/CLI access alongside a visual grid and workflow editor | Wants a single bill covering 50+ pre-bundled data vendors |

## In their words

### Pain
> "It works great for testing, but as we scale our account volume into the thousands per week, the credit cost for multi-step fallback cascades is getting absurd." (Enrichment operator scaling account volume)
> "I love Clay, but for a solo founder it was overkill—most features I didn’t need, and the price was hard to justify." (Solo founder who built an enrichment tool)
> "We quickly used up all our credits inefficiently, and felt anxious watching the # of credits dwindle" (Technical cofounder)
> "I build most outbound lists within claude/codex these days but working directly in the terminal limited my ability to review the data or build workflows." (Builder of a local GTM tool)
> "I was burning credits enriching roofer lists and half came back as info@ anyway." (Cold outbound operator)

### Trigger moments
> "The worst part is testing: even with autorun turned off, changing a dedupe setting re-ran the entire workbook and blew through our entire month’s credits ($1000 in credits burned) with no clear warning." (Former Clay user at a mid-market software company)
> "They also switched out my own AI keys with their own clay credits causing me to spend 15k credits." (Clay user who canceled)
> "I'm trying to start with cold emails for my saas but getting the data from Clay is soo expensive, I cannot afford it at this moment." (SaaS founder starting cold email)

### What changed
> "You cut out the middle man, this is significant." (Direct-API enrichment user)
> "Way more scalable than burning Clay credits on sourcing." (Clay Legacy Starter user)
> "I host a local n8n server my pc for free, use google ai studio API pay as you go to scrape and I pull it into Notion." (Sales development representative)

### Why they chose us
No BYOK Table customer quotes yet (`pre-launch`). Revisit after first GitHub users/stargazers try the workspace.

## Sources

- `landing/research/data/public-quotes.md` (61 verified public quotes from Reddit, HN, G2, Trustpilot, X, Capterra)
- `landing/research/findings.md`
- `landing/features.md` (verified against `mherzog4/byok-grid` `main` at `5102a69`)
