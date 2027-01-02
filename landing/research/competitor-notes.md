# Competitor research working notes: BYOK Table

Status: working notes for Step 3 of 14. Not the final brief. Matt still needs to confirm the gaps and choose one positioning sentence. `landing/competitors.md` has not been written.

## Based on

- Homepage and pricing page of all five competitors, plus selected official docs, read 2027-01-01.
- Step 2 quotes are referenced as Q01–Q61 from `landing/research/data/public-quotes.md` and are not copied.
- New quotes are C01–C37 from `landing/research/data/competitor-reviews.md`: 37 quotes from 33 reviews (n8n 9 quotes / 8 reviews; Apollo.io 11 / 10; Cargo 5 / 5; Bitscale 12 / 10; Clay 0 new).
- BYOK Table product facts come from `landing/product.md` and `landing/features.md` (code at `5102a69`). BYOK Table is pre-launch, but these features are recorded as implemented on that commit.
- Prices are shown with the symbol the page used. Only Apollo's structured pricing data and n8n's euro pages make the currency explicit; the other pages show `$` without naming a currency code.
- Access issues:
  - Apollo's rendered pricing text did not include plan amounts. Amounts below come from the structured data in the same official page, labeled as such.
  - Trustpilot fetches timed out for `www.trustpilot.com/review/n8n.io`, `www.trustpilot.com/review/apollo.io`, `www.trustpilot.com/review/bitscale.ai`, `uk.trustpilot.com/review/apollo.io?stars=3`, and `uk.trustpilot.com/review/getcargo.ai`. Other UK and Canadian Trustpilot pages did load.
  - One Reddit page returned 403 (`https://www.reddit.com/r/coldemail/comments/1q2u9i2/need_suggestions_on_my_cold_email_strategy/`); other Reddit pages often showed only the original post.
  - Cargo's G2 page showed no reviews, and Bitscale's Trustpilot page showed no reviews.
- Guarantee entries marked "not shown" mean the pricing page did not show a guarantee or refund policy; separate terms pages were not checked unless a link is given.

## Existing Step 2 quote index

- **Clay:** Q01, Q02, Q03, Q04, Q05, Q08, Q09, Q10, Q14, Q16, Q17, Q19, Q21, Q22, Q23, Q26, Q27, Q30, Q32, Q35, Q36, Q37, Q38, Q39, Q40, Q46, Q47, Q48, Q49, Q50, Q51, Q52, Q53, Q54, Q55, Q56, Q57, Q60. Q06, Q07, and Q58 mention Clay or compare with it only in passing. Q18, Q25, Q28, and Q29 come from related discussions but do not name Clay in the quote itself.
- **n8n:** Q10, Q11 (user of n8n and Claude, per role label), Q12, Q21, Q43, Q44, Q45, Q60.
- **Apollo.io:** Q40 (Clay's Apollo integration), Q41, Q42.
- **Cargo and Bitscale:** none.

## Clay

Based on: homepage, pricing page, and existing Step 2 quotes only. Read 2027-01-01.

- **Promise:** "Build systems to grow revenue". Subheadline: "Infrastructure to get any data, run agentic workflows, and launch GTM plays." Aimed at GTM engineers and GTM teams ("GTM engineers build on Clay"), plus revenue operations and sales reps. Main claim: outcome / category. Assumes familiarity with GTM, CRM sync, and enrichment. ([home](https://www.clay.com), 2027-01-01)
- **Offer** ([pricing](https://www.clay.com/pricing), 2027-01-01):
  - Free: 500 actions/mo, 100 data credits/mo, unlimited seats, up to 100 runs per workflow, waterfalls, Claygent, own API keys; no phone enrichment. The FAQ says free tables have up to 200 rows.
  - Flex: $50/mo, monthly only; 3K actions/mo, 500 data credits/mo.
  - Launch: $167/mo shown on the annual-discounted card (10% annual saving); $185/mo starting price stated in the FAQ. 15K actions/mo and 2.5K data credits/mo.
  - Growth: $446/mo shown on the annual-discounted card; $495/mo starting price stated in the FAQ. 40K actions/mo and 6K data credits/mo. Adds CRM sync, webhooks, and HTTP API integrations.
  - Enterprise: not shown (Custom; annual commitment per FAQ). Credit budgets and workflow/workbook usage limits are listed only for Enterprise.
  - Separate free trial: not shown. Guarantee or refund policy: not shown.
  - All plans list unlimited users.
- **BYOK / credits:** Data credits buy marketplace data and AI; Actions measure platform usage. With your own API keys, "Each run will count as one Action, but no Data Credit will be used." BYOK is available on Free. No-result enrichments charge neither. Top-ups on Flex, Launch, and Growth cost a 30% premium. Actions do not roll over. Clay also says variable AI models are charged at token cost "with no markup". The pricing page differs internally on some details: 200+ providers in the plan table versus 150+ partners in the FAQ, and table rollover limits versus FAQ rollover limits. Do not build a public claim around those details.
- **Proof shown first:** "Trusted by more than 500,000 leading GTM teams of all sizes.", followed by customer testimonials and result figures (+140% outbound pipeline, 80%+ enrichment coverage). Later sections cite one contract for 200+ data and AI vendors and name Anthropic, Intercom, Mistral AI, OpenAI, and Canva.
- **Customers love:** Bundled access to many providers in one place (Q23, Q37, Q55), waterfall coverage (implied by Q25), and scale for serious organizations (Q51).
- **Customers hate:** Cost (Q01, Q17, Q19, Q22, Q30, Q39, Q53, Q56); unpredictable or opaque credit burn (Q35, Q36, Q46, Q47, Q48, Q50, Q54); learning curve (Q32, Q38, Q52, Q53); limits and failures on larger runs (Q02); support (Q49).
- **Why they switch away:** Escalating credit cost and unexpected runs; some keep Clay and move only routine enrichment to direct APIs, n8n, or coding agents (Q06–Q08, Q56, Q57, Q60). Data control (Q05). New Bitscale reviews also describe customers arriving from Clay after a pricing update (C36).
- **Their real strength:** The bundled data marketplace under one contract, so customers don't need separate subscriptions to each provider. Do not fight Clay on number of ready-to-use data providers.
- **Most notable:** Own API keys are already offered by every Clay plan, including Free; they still consume Actions.

## n8n

Based on: homepage, pricing page, license and help docs; 8 existing quotes and 9 new quotes from 8 reviews. Read 2027-01-01.

- **Promise:** "Build the agent. Understand its workflow." Subheadline: "n8n is the platform for agents and workflows you can follow. Open any step, see what it does, and explain to anyone who runs it." Aimed at technical teams, developers, and enterprises (IT, security, DevOps, sales). Main claim: difference / category. Uses technical terms such as on-prem, MCP, and SIEM. ([home](https://n8n.io), 2027-01-01)
- **Offer** ([pricing](https://n8n.io/pricing), 2027-01-01; prices shown in euros):
  - Community Edition: self-hosted; € price not shown on the pricing page. n8n's help center says it is free to use on your own infrastructure ([help](https://support.n8n.io/article/can-i-get-n-8-n-for-free), 2027-01-01).
  - Starter: 20€ /mo, billed annually; 2.5K workflow executions; hosted; 5 concurrent executions; 1,600 Assistant credits/month.
  - Pro: 50€ /mo, billed annually; hosted; described as for solo builders and small teams. Execution allowance: not shown in the returned plan card. Up to 9,600 Assistant credits/month.
  - Business: 667€ /mo, billed annually; shown as self-hosted, with an additional hosting option label. 30 days of insights, queue mode, Git version control.
  - Enterprise: not shown (Contact Sales); hosted or self-hosted.
  - Startup plan: 50% off Business for qualifying companies under 20 employees.
  - All plans: unlimited users, workflows, and integrations. Monthly-billing prices: not shown.
  - Free trial: Cloud trial needs no credit card and includes Pro-level features, 1,000 executions, and 5 concurrent executions. Cloud trial length: not shown. Business trial: 14 days, credit card required.
  - Guarantee: not shown. Business cancellation FAQ says annual cancellation takes effect at the end of the annual term and "n8n does not offer pro-rata refunds."
- **BYOK / credits:** Cloud pricing counts full workflow executions, regardless of steps or data volume. Over quota, workflows continue but overage charges may apply. Self-hosted Assistant uses BYOK. Users can also use provider credentials or optional prepaid Gateway credits for supported services on select Cloud plans ([Gateway credits](https://blog.n8n.io/gateway-credits/), 2027-01-01).
- **License:** The main n8n code uses the Sustainable Use License: use or modification is limited to internal business purposes or non-commercial or personal use; distributing to others is allowed only free of charge for non-commercial purposes. Files marked `.ee.` need an Enterprise license ([license](https://raw.githubusercontent.com/n8n-io/n8n/master/LICENSE.md), 2027-01-01).
- **Tables:** n8n has built-in data tables that users can browse and edit in the UI, with CSV import/export. Docs describe them as suitable for light to moderate data storage; default limit 200 MiB per instance, adjustable when self-hosted ([docs](https://docs.n8n.io/data/data-tables/), 2027-01-01). Do not claim n8n has no editable tables.
- **Proof shown first:** "Running in production at Fortune 500 companies." After role-based examples: top 50 GitHub project with 216.2k stars, 4.7/5 on G2, and 250k+ developers in the community. Later: Huel, Vodafone, Koralplay, and K33 case studies.
- **Customers love:** Flexibility, many integrations, and self-hosting with control over data and costs (Q43, C01, C02, C09; Q12).
- **Customers hate:** Debugging and managing complex workflows (C03, C04, C05, C07); learning curve (Q11, Q45, C05); maintenance and self-hosting overhead (Q10, Q11, Q44, C06); cost for personal use (C08).
- **Why they switch away:** No collected review explicitly says the person left n8n. Friction mentioned: updates that break workflows (Q11), debugging, and maintenance.
- **Their real strength:** General-purpose automation across almost any department and tool, with 500+ native integrations and a large community. Do not fight n8n on integration breadth.
- **Most notable:** n8n is the closest rival on free self-hosting and own keys, and it already advertises mock data, retries, and run history. The clearest licensing difference is MIT versus the Sustainable Use License.

## Apollo.io

Based on: homepage, pricing page, LLM key docs, and reviews; 11 new quotes from 10 reviews plus Q41 and Q42. Read 2027-01-01.

- **Promise:** "Grow revenue with one connected GTM system". Subheadline: "Spend more time selling, not managing tools — with the agentic system that works where you work: Apollo, Claude, ChatGPT, and more." Aimed at go-to-market teams, sales reps, and enterprises. Main claim: outcome / all-in-one category. Accessible to sales users. ([home](https://www.apollo.io), 2027-01-01)
- **Offer** ([pricing](https://www.apollo.io/pricing), 2027-01-01):
  - The visible page text returned by the fetch showed plan names but no plan amounts. The same official page's structured data lists: Free Plan 0 USD; Basic Plan 49 USD; Professional Plan 99 USD; Enterprise Plan "Contact for pricing" (price: not shown). Basic and Professional are marked as monthly price specifications. Per-seat basis is not stated in that structured data; the FAQ refers to seats.
  - Third-party conflict: Datablist reports monthly billing of Free $0 (75 credits/month), Basic $65 per seat/month (2,500 credits), and Professional $99 per seat/month (4,000 credits), page updated December 23, 2026 ([Datablist](https://www.datablist.com/reports-and-trackers/apollo-pricing), read 2027-01-01). Verify Apollo's visible prices before quoting Apollo prices publicly.
  - Free plan stays free with no time limit. Free trial includes credits and most features of the selected plan; trial length not shown. Annual billing is prepaid for 12 months at a discount; annual prices not shown.
  - All seats on an account must be on the same plan. API access is listed under Custom plans in the FAQ.
  - Guarantee: not shown. Downgrades get no refund for unused time.
- **BYOK / credits:** Credits pay for emails, phone numbers, AI research, and more. Credits are pooled, reset each billing cycle, and do not roll over, including purchased add-on credits. Add-on credits renew automatically. Admins can set per-user credit caps. Certain plans allow a customer's own OpenAI, Perplexity, or Anthropic key; those AI features are then billed directly by the AI provider ([docs](https://knowledge.apollo.io/hc/en-us/articles/41236799633549-Connect-Your-Own-LLM-Key-to-Apollo), 2027-01-01).
- **Proof shown first:** "Join over 600,000 companies using Apollo". Later case-study testimonials appear at the end of the returned pages. The pricing page shows "4.7/5 based on 9,690 reviews".
- **Customers love:** Built-in contact database combined with prospecting and outreach (C10, C18).
- **Customers hate:** Outdated or inaccurate contact data (Q42, C12, C17); credits and pricing (C11, C13, C14, C15, C20); cluttered interface and learning curve (C11, C17); unexpected credit use (C19, C20); unclear import reports (C16); compliance controls (Q41).
- **Why they switch away:** No new saved quote explicitly describes leaving Apollo. A Reddit user at a small team questioned whether to keep paying because of rising bounce rates ([Reddit](https://www.reddit.com/r/growmybusiness/comments/1yr7hh1/is_apollo_still_worth_paying_for_in_2027_has/), 2027-01-01). One 1/5 G2 reviewer reported receiving a refund after migration and import problems.
- **Their real strength:** A built-in B2B database (homepage: 240M+ contacts and 30M+ accounts) connected directly to email sequences and dialing. BYOK Table has neither a contact database nor native outbound sequencing.
- **Most notable:** Apollo is more of a data-and-outreach product than a direct substitute for a custom enrichment grid; BYOK users could still use Apollo data through their own API (assumption).

## Cargo

Based on: homepage, pricing page, credit and OpenAI docs; 5 new quotes from 5 Soft Atlas reviews. Read 2027-01-01. The requested getcargo.io pages carry getcargo.ai branding; https://www.getcargo.ai/pricing returned the same content as https://www.getcargo.io/pricing.

- **Promise:** "GTM infrastructure for coding agents". Subheadline: "Give your coding agent the primitives to build your go-to-market. Cargo runs it." Aimed at GTM engineers and their coding agents (Claude Code, Cursor, Codex), and at revenue leaders who want a managed build. Main claim: category / audience. The most technical of the five. ([home](https://www.getcargo.io), 2027-01-01)
- **Offer** ([pricing](https://www.getcargo.io/pricing) and [credit docs](https://docs.getcargo.ai/get-started/purchase-credits), 2027-01-01):
  - Free: $0; 100 credits at sign-up, valid 30 days; no card; every integration; community support. Before a first purchase, phone-number finding is excluded and AI chats are limited to 50 credits a day.
  - Pay as you go: $0.08/credit; minimum purchase $10; no commitment; credits last 12 months; optional automatic top-up.
  - Growth: $1,000/mo, billed monthly; 15,000 credits a month ($0.067/credit). Yearly: $10,000 a year, 180,000 credits, two months free.
  - Enterprise: not shown (Custom); annual contract; SSO and custom limits.
  - Service add-ons: Advisory +$2,000/mo (3-month term); Co-build +$4,000/mo (6-month term); Managed from $10,000/mo (12-month term). All upfront.
  - Guarantee: full refund within the first 14 days of a paid subscription, no questions asked.
- **BYOK / credits:** One credit pool covers tools, AI tokens, workflow steps (100 steps = 1 credit), saved records, hosting, and mailboxes. OpenAI can run on Cargo credits or the customer's own API key ([OpenAI docs](https://docs.getcargo.ai/integration/openai), 2027-01-01). The exact charge for a connector call using one's own key: not shown. When credits run out, workflows pause and no data is lost.
- **Proof shown first:** "Trusted by GTM teams at", with company names and results including Augment Code, Weights & Biases, WorkOS (−40% enrichment cost), Descript (2x pipeline), and Ashby (1,000+ h saved).
- **Customers love:** Orchestrating signals, enrichment, CRM routing, and outreach across internal and external data (C21, C22, C24).
- **Customers hate:** Learning curve (C23, C25); credit consumption during testing (C25). This evidence is thin.
- **Why they switch away:** Not shown in the collected reviews. The review containing C22 says the team built its stack on Cargo plus specialized tools rather than using an all-in-one like Clay, for less money.
- **Their real strength:** Managed, governed GTM orchestration for teams: territory routing, CRM and warehouse connections, code review, traces, and optional done-for-you services. Do not fight Cargo on team governance or managed production operations.
- **Other review access:** [Cargo on G2](https://www.g2.com/products/gargo-cargo/reviews) showed 0 reviews. [Product Hunt](https://www.producthunt.com/products/cargo-hq/reviews) showed only older reviews (2–3 years old), which were not saved.
- **Most notable:** Cargo speaks directly to the same technical GTM engineers and coding-agent users as BYOK Table, and it already promises to replace DIY scripts, retries, and rate-limit handling.

## Bitscale

Based on: homepage, pricing page, credit and custom API docs, terms; 12 new quotes from 10 G2 reviews. Read 2027-01-01.

- **Promise:** Bitscale's homepage text begins with "AI AGENTS · DATA WATERFALLS · LIVE SIGNALS" and "The GTM data layer for your CRM". The fetched text did not mark a headline separately. Subheadline: "Give your GTM team AI agents, 100+ data sources, live buying signals, and unique data in one place - built for scale." Aimed at GTM teams, RevOps, sales, and marketing teams using Salesforce or HubSpot. Main claim: category. Positioned as needing no engineering help. ([home](https://bitscale.ai), 2027-01-01)
- **Offer** ([pricing](https://bitscale.ai/pricing), 2027-01-01):
  - Free: $0 per month, billed monthly; labeled "Lifetime Free"; no credit card; 200 Bitscale Credits; 20 action columns per grid. The free card lists 10+ B2B data sources, while the comparison section lists 100+ under each plan. Whether the 200 credits renew: not shown on the pricing page.
  - Growth: $149 per month, billed monthly; 5,000 credits. FAQ also lists Growth at $349 for 15,000 credits per month. Unlimited actions, 100+ data sources, HubSpot two-way sync, webhooks and HTTP API.
  - Booster: $799 per month, billed monthly; 50,000 credits; adds Salesforce integration and private Slack.
  - Enterprise: annual billing, "$15K & above"; custom credits; collaborative workspace and templates, custom CRM integrations.
  - Annual billing advertised as "Save 10%"; annual prices: not shown.
  - Free trial: not shown separately from Free.
  - Guarantee: not shown on pricing. [Terms](https://bitscale.ai/terms) (2027-01-01) say refunds follow the contract and that if a plan is canceled with 30 days' notice, a refund is credited within 5–7 working days. The refund amount is not shown.
- **BYOK / credits:** Pricing says credits are spent only when a data provider returns a valid result; failed lookups, formula columns, and CRM syncs are free. Growth and Booster roll over credits up to 3x plan credits. [Credit docs](https://docs.bitscale.ai/ingredients/tutorial-credit-types) (2027-01-01) list separate platform and search credits, and "External Integrations via API" as no credits. Users can connect their own OpenAI key or another API through the HTTP API integration, which the pricing page lists from Growth ([custom API](https://docs.bitscale.ai/ingredients/integrations-customAPI), 2027-01-01).
- **Proof shown first:** "Trusted By 1000 Revops and GTM leaders around the world", then one customer quote about 92% waterfall coverage, then 70% increase in qualified sales leads, $2M pipeline from events in 90 days, and 400 monthly demos.
- **Customers love:** Ease of use, lower cost than Clay, bundled data sources and waterfalls (C26, C30, C36), and two-way CRM enrichment (C29).
- **Customers hate:** Restrictive, confusing, or hard-to-predict credits (C32, C33, C34, C35, C37); unclear run status (C27); initial setup and overwhelm (C28); data coverage and misses (C31, C32).
- **Why they switch away:** No collected review describes leaving Bitscale. Multiple Bitscale reviewers describe coming from Clay for price reasons (C30, C36).
- **Their real strength:** Ready-made enrichment and intent playbooks that non-engineering teams run inside Salesforce and HubSpot without setting up APIs. Do not fight Bitscale on no-code CRM setup or Salesforce depth.
- **Other review access:** [Bitscale on Trustpilot](https://uk.trustpilot.com/review/bitscale.ai) showed 0 reviews.
- **Most notable:** Bitscale is the closest Clay-style grid, and it already advertises unlimited actions on paid plans and supports external APIs with the customer's own keys.

## Doing it themselves

- **What they do:** Python scripts, Claude Code or Codex, Google Sheets or Notion, and direct data and AI provider APIs. DIY, hybrid, or replacement tools appear in 20 of 61 Step 2 quotes.
- **Money:**
  - Claude Code: included in paid Claude plans. Claude Pro is $20/month billed monthly, or $17/month with annual billing ($200 up front). Max $100/month; Ultra $200/month. Free is $0 and does not include Claude Code. ([Claude](https://claude.com/pricing), 2027-01-01)
  - Codex: limited Codex access on ChatGPT Free ($0) and Go ($8/month); Plus is $20/month with expanded access; next tier from $100/month. ([ChatGPT](https://openai.com/chatgpt/pricing/), 2027-01-01)
  - Google Sheets: the cost of personal use was not shown in the content returned from [Google Sheets](https://www.google.com/sheets/about/). Google Workspace shows a starting plan at $7.00 per user/month, excluding tax ([Workspace](https://workspace.google.com/pricing.html), 2027-01-01).
  - Notion: Free $0 per seat/month; Plus $10 per seat/month; Business $20 per seat/month. Paid-plan billing period: not shown beside those prices. ([Notion](https://www.notion.com/pricing), 2027-01-01)
  - Data example, Hunter: Free $0 with 50 credits/month; Starter $49/month billed monthly or $34/month billed yearly, with 2,000 credits/month; one email found costs 1 credit. ([Hunter](https://hunter.io/pricing), 2027-01-01)
  - One Hacker News commenter estimated that Clay's connected providers each have licenses starting around $100–150/mo (Q27, 2025-04-21). This is a commenter's statement, not a current price list.
  - One agency owner reported their whole outbound stack falling from $3,300/month to $700/month after changing it (Q57, self-reported).
  - Illustrative monthly cash cost (assumption): Claude Pro $20 monthly + free Notion or personal spreadsheet + Hunter Starter $49 = $69/month, before any other data, AI API, or hosting costs. If the user already pays for Claude, the extra cash cost is lower. BYOK Table users still pay the same underlying provider costs.
- **Time:** No research quote gives a regular number of hours. Q10 says something can be built in a weekend and then need the next quarter fixing edge cases. Q09 describes setup and maintenance eating too much time. Q13 raises retries, rate limits, and duplicate API charges. Q34 describes limited data review in the terminal. Q28 describes manually updating a table. Illustrative assumption only: 16 hours to build an initial workflow, then 2 hours per week maintaining it; ask Matt for his own estimate before using this publicly.
- **Why they stick with it:** Direct APIs avoid platform markups (Q06, Q07); existing AI subscriptions can be reused (Q58); Claude Code plus a Google Sheet can be enough for a few thousand rows (Q15).

## Doing nothing

- **What it is:** Stay on Clay (or Apollo or Bitscale) and absorb rising costs and unexpected credit use, cut enrichment coverage, or send outbound without enrichment.
- **Money:**
  - Clay Launch for 12 months: 12 × $185 = $2,220 if paid monthly, or 12 × $167 = $2,004 at the annual rate. Clay Growth: 12 × $495 = $5,940 monthly, or 12 × $446 = $5,352 at the annual rate. Calculated from [Clay pricing](https://www.clay.com/pricing), 2027-01-01; excludes top-ups and plan changes.
  - Reported losses: $1,000 in credits burned by an unexpected rerun (Q36); 15,000 credits after the platform allegedly switched from the user's own AI keys to Clay credits (Q46); another $1,500 spent processing data with poor AI results (Q48).
  - Some users stay but spend effort rationing credits: building a preprocessing flow in n8n (Q60, claimed 60%+ cut), filtering first (Q61, claimed 15% cut), or calling providers directly from Clay (Q39).
- **Missed chances:** A founder who could not afford Clay enrichment for cold email (Q17). A Hacker News commenter said that without waterfall enrichment a list might be 50% enriched instead of 90–95% (Q25); this is an unsupported individual estimate. No research number shows the revenue lost from unenriched outbound. Any such figure would be an assumption.
- **Why they don't change:** Clay bundles providers and avoids managing subscriptions (Q23, Q27, Q37, Q55); self-hosting and maintenance take effort (Q10, Q27, Q44); existing tables and team habits would have to move (assumption).

## What everyone already claims

| Shared claim | Competitors |
|---|---|
| AI agents or AI-powered workflows | Clay, n8n, Apollo.io, Cargo, Bitscale (all 5) |
| Use your own API keys | Clay, n8n, Apollo.io (LLM keys on certain plans), Cargo, Bitscale (all 5) |
| Connect to the tools you already use; many integrations | Clay, n8n, Apollo.io, Cargo, Bitscale (all 5) |
| Work with coding agents, Claude, or MCP | Clay, n8n, Apollo.io, Cargo; A Bitscale G2 reviewer mentions that MCP had just reached beta. Not presented as a universal claim for Bitscale. |
| One place for data, instead of stitching tools together | Clay, Apollo.io, Cargo, Bitscale |
| Waterfall enrichment / many bundled data sources | Clay, Apollo.io, Cargo, Bitscale |
| Grow revenue or improve pipeline | Clay, Apollo.io, Cargo, Bitscale |
| Visibility into runs and control | n8n, Cargo, Clay (troubleshooting); Apollo.io describes governance |
| Free way to start | All 5 |

## Gaps

Counts below use distinct reviews or distinct existing questions as labeled by quote; two quotes from the same review count once. Step 2 and new data are combined. A gap needs complaints across at least 3 competitors.

| Gap | Evidence | Does BYOK Table close it? |
|---|---|---|
| Platform costs and credit limits as volume grows | 5 competitors. Clay: Q01, Q03, Q04, Q08, Q16, Q17, Q19, Q22, Q30, Q39, Q53, Q56 (12). n8n: C08 (1). Apollo.io: C13, C14, C15 (3). Cargo: C25 (1). Bitscale: C32, C37 (2). Saved/indexed total: 19. ICP theme across all 61 Step 2 quotes: 22. | Yes for platform fees: MIT, free, no platform credits. Users still pay providers directly, so total savings are not guaranteed. n8n Community Edition is also free. |
| Hard to predict or control usage; testing spends credits | 4 competitors. Clay: Q35, Q36, Q46, Q47, Q48, Q50, Q54 (7). Apollo.io: C11, C19, C20 (3). Cargo: C25 (1). Bitscale: C33, C34 (2). Total 13. ICP theme: 14 of 61. | Yes, partly: five-row tests, bulk-run preview, cancellation, "Only run if" conditions, simulation on up to 20 sample rows without provider calls, per-provider daily/monthly request and token budgets, cell history. Budgets count requests and tokens, not money. Other tools also offer some controls: Clay lists credit budgets for Enterprise; Apollo has per-user caps; Cargo shows cost per run; n8n supports mock data. |
| Hard to tell what happened during a run or debug it | 4 competitors. Clay: Q36, Q50 (2). n8n: C03, C04, C05, C07 (4). Apollo.io: C16 (1). Bitscale: C27 (1). Total 8. | Partial: durable run and step history, cell history with errors, workflow run overlay, and simulation. n8n and Cargo already promise detailed run visibility, so do not claim they lack it. Not proven that BYOK Table is easier; no user testing recorded. |
| Learning curve and handing work to other people | 5 competitors. Clay: Q32, Q38, Q52, Q53. n8n: Q11, Q45, C05. Apollo.io: C11, C17. Cargo: C23, C25. Bitscale: C28. | Only partly, and the primary ICP is technical anyway. Demo-data quickstart and GTM template help a single user start. BYOK Table is single-user, so it does not solve team handoff. Keep as an open gap. |
| Inaccurate or insufficient contact data | 3 competitors. Clay: Q16. Apollo.io: Q42, C12, C17. Bitscale: C31, C32. | Not directly. Waterfalls can try the next provider after no match, and column evals compare output with known answers, but BYOK Table supplies no data of its own. Keep as an open gap. |
| No software license that lets a fork-first builder reuse the whole product | Not a recurring complaint in the saved review set. Verified difference: n8n is self-hostable under the Sustainable Use License; the other four are presented as hosted services. | Yes: the whole repository is MIT-licensed. Related Step 2 evidence is limited (Q05, Q26 and the lock-in theme, 6 of 61). Do not claim this is a customer-wide complaint. |

No competitor's homepage leads with a free, MIT-licensed enrichment grid for a single technical builder. This is an observation about the homepages read on 2027-01-01.

## Candidate sentences

The product is pre-launch. The features cited are recorded as implemented in `landing/features.md`; show a working demo in Step 4 before publishing.

1. **Better than Clay because the whole enrichment grid and workflow editor are free under the MIT license and run only on your own API keys, with no platform credits.**
   - Sameness test: passed. Clay, Apollo.io, Cargo, and Bitscale do not offer this on the pages read. n8n Community Edition is free and self-hosted, but it is not MIT-licensed. DIY scripts can avoid platform fees, but the user has to build the grid.
   - Gives up: bundled data, hosted convenience, and multi-user collaboration. Proof needed: LICENSE, quickstart demo, and a run showing only the user's provider credentials.

2. **Better than n8n because the entire app is free to fork under the MIT license, and each table can use built-in enrichment waterfalls across 2 to 10 of your own data providers.**
   - Sameness test: passed as a combination. Other tools have waterfalls, and n8n can be forked, but none of the five presents both an MIT-licensed whole product and built-in enrichment waterfalls. Do not say n8n cannot build waterfalls.
   - Gives up: n8n's breadth of general automation and integrations. Uses "MIT", which technical builders understand better than other visitors; the primary ICP is technical. Proof needed: LICENSE and a waterfall demo.

3. **Better than building your own enrichment scripts because you get a ready-made, MIT-licensed table and visual workflow editor that runs on your own computer with your own API keys and never charges platform credits.**
   - Sameness test: passed as a combination. All hosted competitors charge platform fees or credits; n8n is free to self-host but not MIT-licensed.
   - Gives up: the full flexibility of custom code and hosted team features. Proof needed: demo of importing a CSV, running a waterfall, and publishing a workflow locally.

Rejected or avoided: leading with "use your own API keys" alone (all five offer it in some form); leading with free self-hosting alone (n8n Community Edition); claiming faster or more scalable performance (no benchmarks); claiming unique dry runs or run history (n8n and Cargo advertise similar controls).

Recommended (assumption): sentence 1, because Clay is the alternative the ICP mentions most and rising credit cost was the most common Step 2 theme.

## Sources

All read 2027-01-01.

- https://www.clay.com — 2027-01-01
- https://www.clay.com/pricing — 2027-01-01
- https://n8n.io — 2027-01-01
- https://n8n.io/pricing — 2027-01-01
- https://www.apollo.io — 2027-01-01
- https://www.apollo.io/pricing — 2027-01-01
- https://www.getcargo.io — 2027-01-01
- https://www.getcargo.io/pricing — 2027-01-01
- https://bitscale.ai — 2027-01-01
- https://bitscale.ai/pricing — 2027-01-01
- https://www.g2.com/products/n8n/reviews — 2027-01-01
- https://www.g2.com/products/apollo-io/reviews — 2027-01-01
- https://www.g2.com/products/bitscale/reviews — 2027-01-01
- https://www.g2.com/products/apollo-io/reviews?page=2 — 2027-01-01
- https://www.g2.com/products/bitscale/reviews?page=2 — 2027-01-01
- https://uk.trustpilot.com/review/n8n.io?stars=3 — 2027-01-01
- https://www.g2.com/products/n8n/reviews?filters%5Bcomment_answer_values%5D%5B%5D=&order=most_recent&nps_score=20 — 2027-01-01
- https://www.g2.com/products/n8n/reviews?page=2 — 2027-01-01
- https://www.g2.com/products/gargo-cargo/reviews — 2027-01-01
- https://www.producthunt.com/products/cargo-hq/reviews — 2027-01-01
- https://docs.getcargo.ai/get-started/purchase-credits — 2027-01-01
- https://docs.getcargo.ai/integration/openai — 2027-01-01
- https://docs.bitscale.ai/ingredients/tutorial-credit-types — 2027-01-01
- https://knowledge.apollo.io/hc/en-us/articles/41236799633549-Connect-Your-Own-LLM-Key-to-Apollo — 2027-01-01
- https://www.reddit.com/r/revops/comments/1qv0787/anyone_using_clay_what_are_things_to_lookout_for/ — 2027-01-01
- https://www.getcargo.ai/pricing — 2027-01-01
- https://ca.trustpilot.com/review/apollo.io?page=3 — 2027-01-01
- https://docs.bitscale.ai/ingredients/integrations-customAPI — 2027-01-01
- https://raw.githubusercontent.com/n8n-io/n8n/master/LICENSE.md — 2027-01-01
- https://www.softatlas.io/cargo — 2027-01-01
- https://www.reddit.com/r/gtmengineering/comments/1pk6i3o/clay_or_nay_n8n_or_go_away/ — 2027-01-01
- https://www.reddit.com/r/growmybusiness/comments/1yr7hh1/is_apollo_still_worth_paying_for_in_2027_has/ — 2027-01-01
- https://www.producthunt.com/products/cargo-hq — 2027-01-01
- https://support.n8n.io/article/can-i-get-n-8-n-for-free — 2027-01-01
- https://claude.com/pricing — 2027-01-01
- https://openai.com/chatgpt/pricing/ — 2027-01-01
- https://workspace.google.com/pricing.html — 2027-01-01
- https://www.notion.com/pricing — 2027-01-01
- https://hunter.io/pricing — 2027-01-01
- https://uk.trustpilot.com/review/bitscale.ai — 2027-01-01
- https://www.google.com/sheets/about/ — 2027-01-01
- https://bitscale.ai/terms — 2027-01-01
- https://www.g2.com/products/bitscale/reviews?page=3 — 2027-01-01
- https://www.datablist.com/reports-and-trackers/apollo-pricing — 2027-01-01
- https://techreviewer.co/products/cargo — 2027-01-01
- https://docs.n8n.io/n8n-community-license — 2027-01-01
- https://docs.n8n.io/data/data-tables/ — 2027-01-01
- https://blog.n8n.io/gateway-credits/ — 2027-01-01
- https://getcargo.ai/alternatives/clay — 2027-01-01
- https://www.softatlas.io/cargo/reviews/cmw3jcgi0000908l5aqwfxyne — 2027-01-01
