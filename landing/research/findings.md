# Research findings

Status: draft for review. The ICP has not been written and should wait until these findings are confirmed.

## Based on

- landing/research/data/public-quotes.md: 61 public quotes from 58 distinct accounts or reviewers, collected 2027-01-01. Dated items range from 2023-10-24 to 2026-12-24; 5 Reddit pages showed only a relative age. These come from users of competitors or adjacent tools, plus some builders of alternatives. None are BYOK Table customers.
- This is the only file in landing/research/data/. It is a Markdown quote collection. Each entry has a quote, source, role, date, URL, SPICED tags, themes, and segment. Counts were calculated with a script.
- Reddit: 21; Hacker News: 13; G2: 11; Trustpilot: 7; Capterra: 2; X: 7.
- The sample is purposive: quotes were selected to cover switching triggers, alternatives, and objections. Counts describe this collection only and are not market shares.

## Numbers

There is no survey or analytics yet.

## Themes

A quote can have more than one theme. Counts are quote counts.

| Theme | SPICED | Count | Strongest quote |
|---|---|---|---|
| High cost or costs growing with volume | Pain; Critical Event | 22 of 61 quotes | "I love Clay, but for a solo founder it was overkill—most features I didn’t need, and the price was hard to justify." (Q30) |
| DIY, hybrid, or competing replacement tools | Decision; Impact | 20 of 61 quotes | "I host a local n8n server my pc for free, use google ai studio API pay as you go to scrape and I pull it into Notion." (Q12) |
| Unpredictable credit burn, opaque runs, and bugs | Pain; Critical Event | 14 of 61 quotes | "We quickly used up all our credits inefficiently, and felt anxious watching the # of credits dwindle" (Q28) |
| Maintenance, self-hosting, and provider-management burden | Objection or complaint | 12 of 61 quotes | "You can build something impressive in a weekend and then spend the next quarter fixing edge cases." (Q10) |
| Using direct provider APIs or own keys | Decision | 9 of 61 quotes | "You cut out the middle man, this is significant." (Q06) |
| Learning curve, usability, and handing work to teammates | Objection or complaint | 9 of 61 quotes | "I also hated onboarding to clay and I consider myself to be not dumb." (Q32) |
| Speed, scale, and row limits | Pain; Critical Event | 9 of 61 quotes | "2. Enriching 1,000 accounts at once also seems to cause Clay to break." (Q02) |
| Value of Clay's bundled providers, waterfalls, and convenience | Decision | 8 of 61 quotes | "Clay lets me run several kinds of enrichment in one place instead of stitching together separate data vendors." (Q37) |
| Data quality and coverage | Pain; Objection or complaint | 7 of 61 quotes | "I was burning credits enriching roofer lists and half came back as info@ anyway." (Q16) |
| Lock-in, data ownership, and privacy | Pain; Decision | 6 of 61 quotes | "i think clay still boxes you in." (Q05) |
| CRM and downstream integration needs | Situation; Pain | 5 of 61 quotes | "It has an Apollo integration but no way to transfer personalized GPT output into Apollo sequences." (Q40) |

### Theme details

#### High cost or costs growing with volume

Quotes: Q01, Q03, Q04, Q08, Q14, Q16, Q17, Q18, Q19, Q22, Q26, Q28, Q30, Q35, Q39, Q43, Q53, Q55, Q56, Q57, Q58, Q61.

> "I’m running data enrichment waterfalls using Clay to find verified work emails, tech stack usage, and recent job postings. It works great for testing, but as we scale our account volume into the thousands per week, the credit cost for multi-step fallback cascades is getting absurd." (Enrichment operator scaling account volume; Q01)

> "I'm trying to start with cold emails for my saas but getting the data from Clay is soo expensive, I cannot afford it at this moment." (SaaS founder starting cold email; Q17)

> "I love Clay, but for a solo founder it was overkill—most features I didn’t need, and the price was hard to justify." (Solo founder who built an enrichment tool; Q30)

What this means for the page: Lead with avoiding per-row credit markup, and also say plainly that users still pay their own data and AI providers.

#### DIY, hybrid, or competing replacement tools

Quotes: Q05, Q06, Q07, Q08, Q11, Q12, Q14, Q15, Q16, Q21, Q28, Q30, Q33, Q34, Q55, Q56, Q57, Q58, Q59, Q60.

> "I host a local n8n server my pc for free, use google ai studio API pay as you go to scrape and I pull it into Notion." (Sales development representative; Q12)

> "Way more scalable than burning Clay credits on sourcing. Claude Code is probably overkill unless you’re building custom scraping workflows." (Clay Legacy Starter user; Q14)

> "I build most outbound lists within claude/codex these days but working directly in the terminal limited my ability to review the data or build workflows." (Builder of a local GTM tool; Q34)

What this means for the page: Position BYOK Table as a visual grid with durable workflows on top of the same direct APIs that people currently wire together with Claude Code or n8n.

#### Unpredictable credit burn, opaque runs, and bugs

Quotes: Q03, Q16, Q28, Q35, Q36, Q46, Q47, Q48, Q49, Q50, Q54, Q59, Q60, Q61.

> "The worst part is testing: even with autorun turned off, changing a dedupe setting re-ran the entire workbook and blew through our entire month’s credits ($1000 in credits burned) with no clear warning. The stop button doesn’t actually stop the process, it just cancels anything queued, so you watch your credits continue dwindling." (Former Clay user at a mid-market computer software company; Q36)

> "They also switched out my own AI keys with their own clay credits causing me to spend 15k credits." (Clay user who canceled the subscription; Q46)

> "2) We quickly used up all our credits inefficiently, and felt anxious watching the # of credits dwindle" (Technical cofounder who built an alternative lead-gen tool; Q28)

What this means for the page: Show a five-row test, a bulk-run preview, workflow simulation, and per-provider request limits near the top of the page; predictable spending matters as much as lower spending.

#### Maintenance, self-hosting, and provider-management burden

Quotes: Q09, Q10, Q11, Q13, Q23, Q27, Q38, Q43, Q44, Q45, Q51, Q59.

> "Clay connects many providers that each have licenses starting around $100-150/mo. Even if you open source your solution, users would still have to purchase subscriptions individually, manage their usage, etc. This can get expensive quickly. On top, it takes time and is annoying. Lastly, there's complexity to self-hosting the AI and web scraping stuff. I'm unsure if there are many GTM teams willing to put up with hosting this themselves." (Hacker News commenter responding to an open-source Clay proposal; Q27)

> "dealing with Docker, keeping the server updated, and configuring a proper production environment can be a real hurdle if you don’t have DevOps support." (Customer service associate at a small business; Q44)

> "You can build something impressive in a weekend and then spend the next quarter fixing edge cases." (Sales operations tool user; Q10)

What this means for the page: Answer the maintenance objection with the local Node.js quickstart, single SQLite file, retries, and durable run history; do not imply that self-hosting requires no upkeep.

#### Using direct provider APIs or own keys

Quotes: Q06, Q07, Q08, Q12, Q27, Q39, Q46, Q57, Q58.

> "Its cheaper with Claude if you set it up right. You basically skip Clay's markup on enrichment credits and go directly to the data provider APIs." (Cold email operator using Claude and MCP; Q07)

> "Cost, Clay can be very expensive, but to get around this, we use HTTP Requests with the Polaris API." (Clay user at a small business; Q39)

> "Claude code enables you to build your own clay so when you run it, you no longer have to pay credits for enrichment, it's a script you run on your computer or vps, you only pay for the actual data enrichment costs from the data companies you sync with. You cut out the middle man, this is significant." (Cold email forum commenter; Q06)

What this means for the page: Use the plain-language phrase "use your own API keys" alongside "BYOK".

#### Learning curve, usability, and handing work to teammates

Quotes: Q11, Q31, Q32, Q34, Q38, Q45, Q52, Q53, Q54.

> "After I tried uploading a CSV progress bar shows on top and thats it no notif that my csv has been uploaded. Plus the table after the data was loaded was expanded vertically because some of the text some columns had very long texts in them." (Tester of an open-source Clay alternative; Q31)

> "In practice, one or two people on the team become the ones who actually build and maintain the tables, while everyone else just files requests with them." (Site reliability analyst at a small business; Q38)

> "I also hated onboarding to clay and I consider myself to be not dumb." (Hacker News commenter; Q32)

What this means for the page: Use the demo-data quickstart and GTM template to show a first result quickly, and be clear that the workspace is single-user.

#### Speed, scale, and row limits

Quotes: Q01, Q02, Q04, Q15, Q33, Q35, Q36, Q48, Q51.

> "One of our clients wants to use Clay automations and have Clay serve as their central database. We’re running into a few limitations: 1. Any lookup beyond 300 records causes the automation to fail. 2. Enriching 1,000 accounts at once also seems to cause Clay to break." (GTM engineering agency operator; Q02)

> "It works great for testing, but as we scale our account volume into the thousands per week, the credit cost for multi-step fallback cascades is getting absurd." (Enrichment operator scaling account volume; Q01)

> "I have 10k clay credits per month so that won’t cover it." (Operator with a large email list; Q04)

What this means for the page: Back performance and scale claims with a reproducible benchmark before publishing them; the supported default deployment is a single node.

#### Value of Clay's bundled providers, waterfalls, and convenience

Quotes: Q18, Q23, Q25, Q27, Q37, Q51, Q55, Q56.

> "You're probably not going to save money by spending more time stitching together multiple tools, instead of doing everything at once in Clay." (Commenter who compiled a list of Clay alternatives; Q23)

> "Clay consolidates a lot of providers for me so I don't have to have subscriptions to each one. I was saying do unlimited credits there." (Enrichment user building target account lists; Q55)

> "The problem with not using Clay is that most of them dont do waterfall enrichment. So you’re just gonna end up with a list with 50% enriched instead of 90-95%…" (Hacker News commenter; Q25)

What this means for the page: Show the connectors that exist and explain how to add any HTTPS API or OpenAPI lookup, rather than implying BYOK Table bundles the same large data marketplace as Clay.

#### Data quality and coverage

Quotes: Q16, Q20, Q25, Q29, Q42, Q48, Q60.

> "Clay is overkill for local. I was burning credits enriching roofer lists and half came back as info@ anyway." (Local-business cold email operator; Q16)

> "The downside of Apollo is that currently it doesn't have the most accurate data on phone numbers and this is based on experience going through 2-3 thousand leads." (Sales development representative at a mid-market company; Q42)

> "We currently have ZoomInfo and use an agency but have found the enrichment from both to be disappointing. Our target customers are Enterprise companies so Revenue data is really important and we operate in both Europe and the US." (RevOps manager at a B2B SaaS company; Q20)

What this means for the page: Explain that result quality depends on the providers the user connects, and show provider hit rates and column evaluations.

#### Lock-in, data ownership, and privacy

Quotes: Q02, Q05, Q06, Q26, Q41, Q43.

> "you're on point but i think clay still boxes you in. i've tried their cli and right now i'm just using it so i can migrate the data over to supabase." (Clay user migrating data to Supabase; Q05)

> "Unlike traditional SaaS automation tools that charge per step or limit access to your data, n8n lets us run complex, high-volume workflows without constantly worrying about costs spiraling upward." (Customer service associate at a small business; Q43)

> "My biggest frustration with Apollo.io comes down to its limited native controls for UK recruitment compliance, which creates extra admin overhead for our team." (Senior talent acquisition and recruitment manager; Q41)

What this means for the page: Treat local data ownership as a supporting benefit rather than the main switching trigger.

#### CRM and downstream integration needs

Quotes: Q23, Q24, Q40, Q41, Q59.

> "i dont even use a crm blushes." (Person just starting outbound; Q24)

> "It has an Apollo integration but no way to transfer personalized GPT output into Apollo sequences." (Clay user at a small business; Q40)

> "claude writes most of our enrichment flow, but it never suggested checking CRM for existing customers or open deals before spending credits. we only added that because we remembered to ask, and that gap is the job." (Founder of a B2B GTM and AI revenue systems company; Q59)

What this means for the page: State clearly that HubSpot contacts is the only native CRM integration, and show CSV and signed webhooks for other destinations.

### SPICED coverage

Situation: 26 quotes, Critical Event: 21 quotes, Pain: 35 quotes, Decision: 22 quotes, Impact: 9 quotes, Objection or complaint: 13 quotes.

The public posts were not answers to a fixed survey, so no survey-to-SPICED mapping table applies.

## Segments we see

Each quote is assigned to one segment based on the author context. Many authors did not state a role. Segment sizes are only counts within this sample. No conversion data exists to say which segment converts best.

- **Technical GTM engineers and DIY builders: 16 of 61 quotes.** People who already write scripts or connect APIs through n8n, Claude Code, or MCP. They want direct API costs and control, and they value retries, visible errors, and a grid for reviewing data. Closest fit to the technical audience in the page brief. This is an interpretation, not a measured conversion result. Sources: Reddit 6, Hacker News 4, X 4, G2 2. Most common themes: DIY, hybrid, or competing replacement tools (10), high cost or costs growing with volume (7), unpredictable credit burn, opaque runs, and bugs (5). Quotes: Q01, Q03, Q05, Q11, Q15, Q21, Q26, Q28, Q33, Q34, Q43, Q44, Q58, Q59, Q60, Q61.
- **Solo founders, beginners, and small-budget operators: 7 of 61 quotes.** People starting outbound or running a small operation who cannot justify Clay's subscription and need a narrow workflow, such as importing a list and enriching it. They may not need a CRM or team features. Some of them may also find self-hosting difficult. Sources: Reddit 3, Hacker News 3, Capterra 1. Most common themes: high cost or costs growing with volume (5), DIY, hybrid, or competing replacement tools (3), using direct provider APIs or own keys (1). Quotes: Q12, Q16, Q17, Q22, Q24, Q30, Q53.
- **RevOps and teams sharing data across several people: 6 of 61 quotes.** People keeping CRM or other company data clean and making it available to several colleagues. Lower fit today because BYOK Table has no built-in multi-user accounts and only HubSpot contacts as a native CRM. Sources: G2 3, Reddit 2, Trustpilot 1. Most common themes: maintenance, self-hosting, and provider-management burden (2), learning curve, usability, and handing work to teammates (2), data quality and coverage (1). Quotes: Q10, Q20, Q36, Q38, Q41, Q52.
- **Agencies and high-volume outbound operators: 5 of 61 quotes.** People running enrichment for clients or at high volume, where credit costs affect margins and larger batches hit limits. They often need to hand work to clients or teammates, which conflicts with the single-user design. Sources: Reddit 2, G2 2, X 1. Most common themes: high cost or costs growing with volume (3), speed, scale, and row limits (2), using direct provider APIs or own keys (2). Quotes: Q02, Q08, Q35, Q45, Q57.
- **Role or segment not stated: 27 of 61 quotes.** Reviewers and commenters who did not give enough context to place them in a segment. Do not assign these to a segment without more information. Sources: Reddit 8, Hacker News 6, Trustpilot 6, G2 4, X 2, Capterra 1. Most common themes: value of Clay's bundled providers, waterfalls, and convenience (8), high cost or costs growing with volume (7), unpredictable credit burn, opaque runs, and bugs (6). Quotes: Q04, Q06, Q07, Q09, Q13, Q14, Q18, Q19, Q23, Q25, Q27, Q29, Q31, Q32, Q37, Q39, Q40, Q42, Q46, Q47, Q48, Q49, Q50, Q51, Q54, Q55, Q56.

The page brief names GTM engineers, RevOps builders, and technical founders/growth operators. Technical GTM builders and solo or technical founders appear clearly. RevOps appears only rarely as a self-identified role (one RevOps manager, Q20). A sales development representative hosting a local n8n server also appears (Q12) and was not named separately in the brief.

## Language people use

Counts are within the saved quote excerpts only, so they undercount the surrounding posts.

| Phrase | Quotes containing it |
|---|---|
| waterfall(s) / waterfall enrichment | 3 of 61 |
| burn / burned / burnt / burning | 8 of 61 |
| markup | 1 of 61 |
| BYOK | 0 of 61 |
| GTM | 2 of 61 |
| n8n | 5 of 61 |
| Claude / Codex | 6 of 61 |
| self-hosting / self-hosted | 3 of 61 |
| maintain / maintenance | 6 of 61 |

Useful phrases: "waterfall enrichment", "burning through Clay credits", "Clay's markup on enrichment credits", "You cut out the middle man", "stitching together separate data vendors", and "filter first, enrich later". Q46 refers to "my own AI keys". No saved excerpt uses the acronym "BYOK"; in the wider X search, that acronym mostly appeared in posts promoting competing tools.

## Surprises and gaps

- **Many people looking for alternatives still like Clay.** Several quotes begin with praise such as "I love Clay" (Q30, Q56). The complaint is usually about price, credit control, or paying for features they do not use.
- **Switching is often partial.** People move routine email and phone waterfalls to scripts or another tool and keep Clay for harder AI research or as part of a hybrid setup (Q08, Q14, Q56, Q60). The full comment behind Q08 says the operator kept Clay's AI research agent for local businesses and hard-to-find contacts.
- **BYOK shifts work to the buyer.** Clay bundles access to many providers. A BYOK user must sign up for each provider, pay each provider, and manage usage (Q27, Q55). Free software does not mean free enrichment.
- **Coding agents are a major current alternative.** In recent posts, Claude Code, Codex, and MCP connections appear frequently as replacements. No selected quote describes someone switching to Cargo.
- **Privacy and self-hosting are secondary triggers.** Cost and unexpected credit loss come up more often than a desire to host data locally. One of the clearest statements about keeping data in-house is about self-hosted n8n (Q43).
- **Open-source and self-hosting skepticism is concrete.** Objections concern stitching providers together, managing subscriptions, maintaining servers, handling updates, and rough interfaces (Q11, Q23, Q27, Q31, Q44). One Clay user argues that Clay is better for scaling (Q51).
- **Single-user limit:** Agencies and teams describe handing workflows to clients or colleagues (Q38, Q45). BYOK Table has no built-in accounts or multi-user collaboration. The current marketing claim "Collaborative tables" remains misleading.
- **CRM limit:** A beginner in this sample uses no CRM (Q24), but other users discuss connecting enrichment to CRMs and sequencing tools, including Salesforce (Q10, Q40, Q59). BYOK Table's only native CRM integration is HubSpot contacts. The HN comment behind Q23 specifically names supporting only HubSpot as a limitation a buyer may have to accept.
- **Performance claims need proof.** Some users report Clay slowing down or failing on larger runs (Q02, Q35), while others trust Clay for scale (Q51). Nothing in this research demonstrates BYOK Table's performance.
- **Crowded category:** Hacker News, Reddit, and X already contain many open-source and local Clay alternatives, including a local SQLite GTM tool announced on 2026-12-23 (Q34). The page should show concrete product behavior to distinguish BYOK Table.
- **Missing data:** No BYOK Table user interviews, survey answers, or analytics. No r/selfhosted quotes, no Cargo reviews, and few first-hand quotes about lower plans restricting use of one's own API keys. Repeated HN launch posts claiming that custom APIs required a $300/month Clay plan were excluded as repeated promotional claims.
- **Related quotes:** Q22, Q24 share an author; Q23, Q25 share an author; Q43, Q44 share an author. Q49 is about a bug and poor support rather than credit burn specifically.
