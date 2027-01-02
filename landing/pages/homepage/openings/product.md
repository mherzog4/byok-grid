# Opening: homepage, product-led

## 2. Hero
<!-- Layout: centered -->

**Headline:** "The open-source Clay alternative you run on your own API keys"
**Subhead:** "BYOK Table gives technical GTM engineers and DIY builders an editable grid and a visual workflow builder to replace their enrichment scripts. Your API providers bill you directly, with no platform credits or Actions on top."
**Checklist:**
- ✓ Chain your data providers into waterfall enrichment
- ✓ Turn your own HTTPS endpoints into enrichment columns
- ✓ Work with the same tables from your coding agent via MCP

**CTA Primary:** `Clone on GitHub` → https://github.com/mherzog4/byok-grid
**Next to the button:** "MIT-licensed. No account or Docker required."
**CTA Secondary:** `Quick start` → #quick-start

> **Visual:** Editable enrichment grid with company rows and results
<!-- TODO: needs screen of the enrichment grid -->

---

## 6. How it works
<!-- Layout: timeline -->

**Headline:** "From a fresh clone to a published workflow"

### Step 1: Start locally with demo data
After cloning the repo, run `npm install` and `npm run quickstart`. The demo connector fills your local grid with sample company data, so you can try BYOK Table before entering an API key.

> **Visual:** Local grid filled with demo company data
<!-- TODO: needs screen of the quickstart grid with demo data -->

### Step 2: Import your list and order your providers
Import a CSV or sync HubSpot contacts, then add your own API keys, which BYOK Table stores encrypted on your machine or server. Put your data providers in order in a waterfall column, and each row stops at the first provider that finds a match.

> **Visual:** Waterfall configuration with ordered data providers
<!-- TODO: needs screen of the waterfall enrichment configuration -->

### Step 3: Test a sample before running the rest
Run the enrichment on a sample and open a cell to check its history, including any errors. When the results look right, preview the bulk run for your selected rows or a saved view.

> **Visual:** Bulk-run preview showing selected rows
<!-- TODO: needs screen of the bulk-run preview -->

### Step 4: Build a visual workflow for repeat work
On the React Flow canvas, connect a row trigger to enrichments, filters, and webhooks. Simulate the draft without calling any provider, then publish it and inspect each run on the same canvas.

> **Visual:** React Flow workflow canvas with connected nodes
<!-- TODO: needs screen of the React Flow workflow builder with a simulated run -->

---
