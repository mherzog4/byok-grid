# SEO working notes: BYOK Table homepage

Status: waiting for Matt to confirm the primary keyword and FAQ questions. `landing/seo-brief.md` has not been written.

- **Date retrieved:** 2027-01-01 (US Eastern)
- **Locale:** United States (location_code 2840), English (language_code en). No country is specified in the product or page brief, so the United States was used.
- **Based on:** `landing/product.md`, `landing/pages/homepage/brief.md`, `landing/pages/homepage/current.md`, `landing/research/icp.md`, `landing/competitors.md`, `landing/story.md`, Google Search Console, and DataForSEO.
- **Traffic note:** The homepage brief lists social/content as primary and organic search for "open source Clay alternative" as secondary, with no traffic split. This research was run as requested.
- **Existing keyword data:** No prior keyword file or Search Console export was found in this landing workspace.

## DataForSEO cost

All calls used `noAiMode: true`.

| # | Endpoint | Query | Actual cost (USD) | Date |
|---:|---|---|---:|---|
| 1 | `/v3/dataforseo_labs/google/keyword_overview/live` | 20 keywords, `include_serp_info: true` | $0.01296 | 2027-01-01 |
| 2 | `/v3/serp/google/organic/live/advanced` | `clay alternative`, depth 10, `people_also_ask_click_depth: 1` | $0.00215 | 2027-01-01 |
| 3 | `/v3/serp/google/organic/live/advanced` | `waterfall enrichment`, depth 10, `people_also_ask_click_depth: 1` | $0.00215 | 2027-01-01 |
| | **Total** | **3 calls** | **$0.01726** | 2027-01-01 |

Scratch copies of the full responses: `/workspace/byok-grid-seo/`.

## Google Search Console

Checked 2027-01-01, 2025-09-01 through 2027-01-01, web search, all countries, including fresh data.

- `sc-domain:mattherzog.xyz`: 257 impressions and 5 clicks overall (Google Search Console, all countries, Jan 2027; retrieved 2027-01-01).
- No impressions for `/byok-grid`, and no visible query related to Clay, enrichment, BYOK, waterfall enrichment, or GTM tools.
- Pages with impressions: homepage (230 impressions, 5 clicks), `/notes/what-is-the-goal` (23 impressions), `/about` (4), `/projects` (2) (Google Search Console, all countries, Jan 2027; retrieved 2027-01-01).
- Visible queries were only name searches ("matt herzog", "matthew herzog") and queries about the meaning of "goal". These account for 40 impressions; the rest are not broken out by visible query.
- `https://www.mattherzog.xyz/`: 0 impressions and 0 clicks (Google Search Console, all countries, Jan 2027; retrieved 2027-01-01).

## Keywords

Sorted by monthly volume. Volumes are estimated 12-month averages. DataForSEO's keyword data was last updated between 2026-12-10 and 2026-12-16 (UTC).

DataForSEO returned data for 8 of the 20 submitted keywords. Its documentation says omitted keywords are not in its database. **"no data" does not mean zero searches.** The ICP's self-hosting and own-API-key language is rarely expressed as a high-volume search term.

KD values of 0 are reproduced exactly as returned. Treat them cautiously: for `lead enrichment tool`, DataForSEO also reports an average of 103.4 referring domains for the saved SERP from 2024-11-20, alongside KD 0 (DataForSEO, US, Jan 2027 (2027-01-01)).

| Keyword | Monthly volume | KD | CPC | Intent | Trend: monthly / quarterly / yearly | Source |
|---|---:|---:|---:|---|---|---|
| clay alternative | 480 | 0 | $34.56 | transactional (also informational) | 50% / 125% / -45% | DataForSEO, US, Jan 2027 (2027-01-01) |
| waterfall enrichment | 170 | 16 | $94.71 | informational | 21% / 21% / 55% | DataForSEO, US, Jan 2027 (2027-01-01) |
| lead enrichment tool | 140 | 0 | $117.25 | informational (also commercial, transactional) | 27% / -33% / 0% | DataForSEO, US, Jan 2027 (2027-01-01) |
| alternatives to clay | 50 | 0 | $44.36 | informational | 0% / -29% / 0% | DataForSEO, US, Jan 2027 (2027-01-01) |
| clay.com alternative | 40 | 0 | $122.79 | navigational (also informational) | -50% / -33% / 0% | DataForSEO, US, Jan 2027 (2027-01-01) |
| open source data enrichment | 10 | no data | no data | informational | -100% / -100% / -100% | DataForSEO, US, Jan 2027 (2027-01-01) |
| gtm engineering tools | 10 | no data | no data | commercial | 0% / 0% / no data | DataForSEO, US, Jan 2027 (2027-01-01) |
| clay vs n8n | 10 | no data | no data | informational | 0% / 0% / -50% | DataForSEO, US, Jan 2027 (2027-01-01) |
| open source clay alternative | no data | no data | no data | no data | no data | DataForSEO, US, Jan 2027 (2027-01-01) |
| free clay alternative | no data | no data | no data | no data | no data | DataForSEO, US, Jan 2027 (2027-01-01) |
| self hosted clay alternative | no data | no data | no data | no data | no data | DataForSEO, US, Jan 2027 (2027-01-01) |
| clay pricing alternative | no data | no data | no data | no data | no data | DataForSEO, US, Jan 2027 (2027-01-01) |
| open source lead enrichment | no data | no data | no data | no data | no data | DataForSEO, US, Jan 2027 (2027-01-01) |
| self hosted data enrichment | no data | no data | no data | no data | no data | DataForSEO, US, Jan 2027 (2027-01-01) |
| waterfall enrichment tool | no data | no data | no data | no data | no data | DataForSEO, US, Jan 2027 (2027-01-01) |
| waterfall enrichment software | no data | no data | no data | no data | no data | DataForSEO, US, Jan 2027 (2027-01-01) |
| byok data enrichment | no data | no data | no data | no data | no data | DataForSEO, US, Jan 2027 (2027-01-01) |
| bring your own key data enrichment | no data | no data | no data | no data | no data | DataForSEO, US, Jan 2027 (2027-01-01) |
| gtm workflow automation | no data | no data | no data | no data | no data | DataForSEO, US, Jan 2027 (2027-01-01) |
| data enrichment workflow | no data | no data | no data | no data | no data | DataForSEO, US, Jan 2027 (2027-01-01) |

## Who ranks today for `clay alternative`

Source: DataForSEO, US, Jan 2027 (2027-01-01), live Google organic SERP, desktop. The response contained 8 organic results, all comparison lists of GTM software. Neither mattherzog.xyz nor byok-grid.vercel.app appeared.

| Organic position | Domain | Title | URL | Snippet |
|---:|---|---|---|---|
| 1 | enricher.io | Top 12 Clay Alternatives for Data Enrichment and ... | https://enricher.io/blog/clay-alternatives | Sep 24, 2024 — The best Clay alternatives in 2026 are Apollo.io, Persana AI, Cognism, and FullEnrich, offering comparable data enrichment and automation at ... Read more |
| 2 | www.flowtools.co | 6 Best Clay Alternatives in 2026 | https://www.flowtools.co/alternatives/clay | Clay alternatives such as Apollo, Unify and Instantly bundle lead data, enrichment and outreach, which can cost less than Clay's credit-based plans. |
| 3 | lucreya.com | Best Clay Alternatives in 2026: Sorted by Which Clay Job You ... | https://lucreya.com/articles/clay-alternatives | Jun 7, 2026 — Persana AI (from $68/mo) is the closest Clay-like tool priced. Smartlead (from $39) or Instantly (from $47). Swaps: Apollo (data + sequencing), ... |
| 4 | www.artisan.co | The best Clay alternatives in 2026 - Artisan AI | https://www.artisan.co/blog/the-best-clay-alternatives | Jul 29, 2026 — The six best Clay alternatives in 2026 · 1. Artisan: The worker, not the workbench · 2. Apollo: The value all-in-one · 3. ZoomInfo: The enterprise ... Read more |
| 5 | fundraiseinsider.com | Clay Alternatives: 13 Tools Compared on Price and Fit (2027) | https://fundraiseinsider.com/blog/clay-alternatives/ | Dec 14, 2026 — The best Clay alternatives in 2027 are Apollo for an all in one database and sequencer, FullEnrich or BetterContact for waterfall. Floqer or ... |
| 6 | www.aicentralresources.com | 20 Best Clay Alternatives (2026): Ranked & Free | https://www.aicentralresources.com/tool/clay/alternatives | Klaviyo is one of the top alternatives to Clay, offering strong feature parity and active development. |
| 7 | www.growthtoday.co | Clay Alternatives: 18 Tools Compared by Price and Use | https://www.growthtoday.co/blog/clay-alternatives | Dec 22, 2026 — Is there a free alternative to Clay? Yes. You can use Prospeo, Pipecorn, Apollo, Unify, Freckle, Databar and Bitscale for free, with limits. Read more |
| 8 | www.chasqui.ai | Clay Alternatives: 8 Tools, Sorted by the Job You're Replacing | https://www.chasqui.ai/blog/clay-alternatives | Aug 13, 2026 — Apollo is the most common all-in-one replacement and the best value. Persana is closest to Clay's AI agent workflow at lower complexity. UpLead ... |

**AI Overview:** yes (DataForSEO, US, Jan 2027 (2027-01-01)). It splits the answer between Clay.com (the GTM platform) and substitutes for modeling clay, then lists GTM alternatives by category. It cites reddit.com, bloomberry.com, linkedin.com, youtube.com, and bobvila.com, among others.

**People Also Ask (DataForSEO, US, Jan 2027 (2027-01-01)):**
- What can I substitute for clay?
- What material is similar to clay?
- What are some free alternatives to clay?
- Who are clay's competitors?
- Is Clay an AI company?
- Why is clay better than Apollo?

The PAA answers were asynchronous AI Overviews with no answer text returned. Winning organic answers for this term are lists of alternative tools.

## Second SERP: `waterfall enrichment`

Source: DataForSEO, US, Jan 2027 (2027-01-01), live Google organic SERP, desktop.

| Organic position | Domain | Title | URL | Snippet |
|---:|---|---|---|---|
| 1 | enrichlayer.com | How waterfall enrichment works, and what each usable ... | https://enrichlayer.com/blog/waterfall-enrichment | Oct 13, 2026 — Waterfall enrichment means asking providers for a value one at a time, in a fixed order, and stopping once one of them returns a value you ... |
| 2 | oneaway.io | B2B Data Enrichment From Scratch: A Step-by-Step Blueprint | https://oneaway.io/blog/waterfall-enrichment | Apr 17, 2026 — Waterfall enrichment queries multiple data providers in sequence until it finds the information you need. For example, it might check Apollo ... Read more |
| 3 | crm-enrichment.com | Waterfall Enrichment in Clay: The Complete Guide | https://crm-enrichment.com/blog/clay-waterfall-enrichment/ | Jan 31, 2026 — This guide covers the setup, recommended provider order, cost optimization, and templates you can copy into Clay today. Clay's waterfall ... Read more |
| 4 | ken.so | Waterfall Enrichment: Definition and Examples / Kenso - Ken AI | https://ken.so/glossary/waterfall-enrichment | Nov 21, 2026 — Waterfall enrichment queries several data providers in sequence for the same field, such as a work email or phone number, and stops at the first ... Read more |
| 5 | runcockpit.co | Waterfall Enrichment: How It Works, Cost & Tools - Cockpit | https://runcockpit.co/blog/waterfall-enrichment/ | Nov 13, 2026 — What is waterfall enrichment? ... It is a lookup that goes through several data providers in order and stops when one returns the value you need. Read more |
| 6 | www.clay.com | How to Enrich Data with AI — Sculptor by Clay | https://www.clay.com/tools/enrich-data | Sculptor connects to your CRM or list, then runs waterfall enrichment across 150+ data providers in sequence for each contact row. It stops the moment it finds |
| 7 | betterenrich.com | Waterfall enrichment tools: Clay, FullEnrich, BetterContact | https://betterenrich.com/blog/waterfall-enrichment-tools | Dec 8, 2026 — The main waterfall enrichment tools split into two kinds. Clay, Floqer and Apollo let you pick the providers and their order, and you pay each ... Read more |
| 8 | www.enginy.ai | Best Waterfall Enrichment Tools in 2026: 7 Tools Compared | https://www.enginy.ai/blog/best-waterfall-enrichment-tools | Sep 28, 2026 — The best waterfall enrichment tools in 2026 are Enginy, Clay, ZoomInfo, FullEnrich, BetterContact, Apollo.io and Surfe. Read more |

**AI Overview:** yes (DataForSEO, US, Jan 2027 (2027-01-01)). A definition followed by steps, use cases, risks, and tools. It cites clay.com, knowledge.apollo.io, fullenrich.com, and others.

**People Also Ask (DataForSEO, US, Jan 2027 (2027-01-01)):**
- What are waterfall enrichments?
- What is waterfall enrichment in Apollo, io?
- Is Waterfall methodology still used?
- Can you give me an example of data enrichment?
- What is the best data enrichment tool?
- Can you give me 5 examples of data and information?

## Google autocomplete and web search

Google autocomplete, US, English, retrieved 2027-01-01 (free; no volume data):

- `clay alternative`: "clay alternative for sculpting", "clay alternative cat litter", "clay alternatives for crafts", "clay alternative open source", "clay alternative for kids", "clay alternative litter", "clay alternative github", "clay alternatives free", "clay alternatives gtm", "clay alternative name"
- `open source clay`: "open source clay", "open source clay alternative", "open source clay 3d printer", "open source clay extruder", "open source clay printer", "open source version of clay", "open clay studio near me", "open source or open-source", "open source explained"
- `waterfall enrichment`: "waterfall enrichment", "waterfall enrichment meaning", "waterfall enrichment apollo", "waterfall enrichment tools", "waterfall enrichment clay", "waterfall enrichment api", "waterfall enrichment apollo meaning", "waterfall enrichment email", "what is waterfall enrichment in sales", "zoominfo waterfall enrichment"

A WebSearch on 2027-01-01 for "open source Clay alternative self hosted data enrichment" returned GitHub projects including OpenGTM, enrichment-kit, openbower, fetch, and bricks. These are web search results, not a measured Google ranking.

## Recommendation (not yet confirmed)

- **Primary:** `clay alternative` — 480/mo, KD 0, transactional (DataForSEO, US, Jan 2027 (2027-01-01)). It has the highest volume among the candidates and is the only one with transactional as its main intent. Because some searches and People Also Ask results concern physical clay, the copy should make clear it is an open-source alternative to Clay.com for data enrichment.
- **Secondary:** `waterfall enrichment`, `lead enrichment tool`, `clay.com alternative`, `open source clay alternative` (no DataForSEO data, but present in Google autocomplete and named in the homepage brief), `alternatives to clay`.

## Proposed FAQ questions

Questions avoid naming competitors, per the SEO skill's FAQ rule.

| Question | Source | Found | Who answers it today | Shape of the winning answer |
|---|---|---|---|---|
| "What is waterfall enrichment, and how does it work?" | PAA for `waterfall enrichment`: "What are waterfall enrichments?"; Google autocomplete: "waterfall enrichment meaning" | searched | enrichlayer.com, oneaway.io, crm-enrichment.com (for `waterfall enrichment`); AI Overview: yes | Definition followed by sequential how-to |
| "How much does it cost if I use my own API keys, and do I need separate accounts with each data provider?" | ICP: Impact; ICP: Objections (provider sprawl); story.md promises | asked | Individual question not checked | Direct explanation; cost depends on providers |
| "How can I keep an accidental re-run from burning through my budget?" | ICP: Pain and Critical Event; competitors.md: What everyone already claims (visibility and control); Clay docs FAQ (WebSearch): "How do I monitor my usage of Data Credits and Actions?" | asked | Clay docs https://www.clay.com/university/guide/credits appears in WebSearch; Google top 3 and AI Overview not checked | FAQ / usage-monitoring explanation in Clay docs |
| "Do I need Docker or a server to run it myself?" | ICP: Objections (self-hosting complexity); story.md plan | asked | not checked | not checked |
| "Why use this instead of building and maintaining my own enrichment scripts?" | ICP: Objections (maintenance burden); competitors.md: The sentence | asked | not checked | not checked |
| "Can it handle thousands of accounts in one run?" | ICP: Objections (skepticism of open-source scale) | asked | not checked | not checked |
| "Can I fork and modify it, and am I locked in to any provider?" | story.md promises (vendor changes or lock-in); competitors.md: What everyone already claims (own API keys, many integrations) | asked | not checked | not checked |
| "Can my team share it, and which CRMs does it work with?" | ICP: Decision and Fit signals (single-user, HubSpot-only); ICP segments | asked | not checked | not checked |

## Gaps

- 12 of 20 candidate keywords have no DataForSEO Labs data (DataForSEO, US, Jan 2027 (2027-01-01)). A Google Ads search-volume lookup could be tried later if Matt wants another paid check.
- Question-specific SERPs were collected only for the two keywords above, to stay within three paid calls. Refresh question research if Matt picks a different primary keyword.
