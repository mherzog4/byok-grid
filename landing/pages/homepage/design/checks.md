# Final checks: homepage (BYOK Table)

Step 13 of 14. Checked `design.html` on 2027-01-01 (ET). The page before the checks is `design/steps/13a-before-checks.html`; the checked page is `design/steps/13-checked.html`.

Fixes were applied directly, as the Step 13 request asked. All of them are in the `<head>` or in attributes, so the page looks the same: full-page screenshots before and after are pixel-identical at 1440px and 390px (0 changed pixels).

| # | Area | Where | Problem | Fix | Kind | Status |
|---|---|---|---|---|---|---|
| 1 | Sharing | `<head>` | No Open Graph or Twitter tags, so shared links showed no preview | Added `og:type`, `og:site_name`, `og:url`, `og:title`, `og:description`, `og:image` (+ type, width, height, alt), `twitter:card=summary_large_image`, `twitter:title`, `twitter:description`, `twitter:image`, `twitter:image:alt`. Made the 1200×630 `og.png`. | image + code | done |
| 2 | Search | `<head>` | No canonical URL | Added `<link rel="canonical" href="https://mattherzog.xyz/byok-grid" />` and `<meta name="robots" content="index, follow" />` | code | done |
| 3 | Sharing | `<head>` | No favicon | Added `<link rel="icon" href="/byok-grid/icon.svg" type="image/svg+xml" />` and `theme-color` `#141414`; copied the existing icon to `icon.svg` | code | done |
| 4 | AI answers | `<head>` | No structured data for the product or the 8 FAQ answers | Added JSON-LD `SoftwareApplication` + `FAQPage` (8 questions, answers word for word from the page) | code | done |
| 5 | Last read | Nav, footer | Two visually hidden spans repeat the prototype's markdown lines, e.g. `[Matt Herzog](https://mattherzog.xyz)`, so screen readers read the markdown and URLs aloud | Added `aria-hidden="true"` to both `.sr-only` spans. The text stays, so the copy check still passes. | code | done |

## Checked, no problem

- `check_design.py`: `Nothing to fix.` before and after the fixes.
- `data-stand-in`: 0. `<img>`: 0 (all visuals are HTML/CSS/SVG).
- Language: `<html lang="en">`. One `h1`; headings go h1 → h2 → h3 with no skipped level. Landmarks: header, nav (labelled), main, footer.
- Title and meta description match `prototype.md` word for word: "Open-Source Clay Alternative on Your API Keys | BYOK Table".
- H1 "The open-source Clay alternative" is 1 line at 1440px. Kept as it is.
- Anchor links: `#quick-start` (6), `#features`, `#pricing`, `#faq` all point to existing ids. No duplicate ids.
- External links (10, all GitHub or mattherzog.xyz) open in the same tab, so `rel="noopener noreferrer"` is not needed. None uses `target="_blank"`.
- FAQ uses native `<details>`/`<summary>`, which works with the keyboard. Focus-visible outlines are present on links and summaries.
- Contrast: body and muted text pass WCAG AA. One decorative arrow "→" (`aria-hidden`) inside the selected hero cell is 4.30:1. It is part of a visual, so it was left alone.
- Horizontal overflow: none at 1440, 1024, 768, 390 or 360px.
- Weight: `design.html` is about 110 KB, with no images. Fonts are Geist and Geist Mono from Google Fonts with `display=swap` and preconnect.
- Reduced motion: no hidden reveal elements. No console errors when served over HTTP.
- JSON-LD parses: `SoftwareApplication`, `FAQPage(8)`.

## Share image

- `landing/pages/homepage/og.png` (copy: `/workspace/byok-og.png`): 1200×630 PNG, about 75 KB.
- Dark `#141414` background, the "BYOK Table" wordmark in Geist, the H1 "The open-source Clay alternative", the subline "Waterfall enrichment on your own API keys. MIT-licensed.", and the hero grid with row 2's waterfall (1 Hunter · miss → 2 Demo · match).
- No lime: brand.md says to keep the lime favicon out of the page. The headline is readable at 400px and 300px wide.
- Source HTML: `landing/pages/homepage/share/og.html`.
