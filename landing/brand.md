---
version: alpha
name: BYOK Table brand
description: "Quiet, direct and precise: a dark editorial page with off-white
  text, thin gray dividers and restrained blue highlights."
colors:
  primary: "#f4f4f5"
  main-action: "#f4f4f5"
  on-main-action: "#141414"
  ink: "#ececec"
  muted: "#a1a1aa"
  background: "#141414"
  surface: "#1c1c1e"
  surface-2: "#1f1f22"
  line: "#2a2a2e"
  accent: "#60a5fa"
  dark: "#1b1b1e"
  line-panel: "#323236"
  line-control: "#48484f"
  surface-hover: "#242428"
  text-secondary: "#d4d4d8"
  active-background: "#172554"
  accent-hover: "#1e293b"
  white: "#ffffff"
  link-underline: "#71717a"
  link-underline-alt: "#737373"
  link-underline-hover: "#e5e5e5"
  anchor: "#52525b"
  selection-source: "#47a3f3"
  on-selection-source: "#fefefe"
  success: "#34d399"
  success-background: "#0f2922"
  warning: "#fbbf24"
  warning-background: "#2b2111"
  diagram-edge: "#8a8a94"
  diagram-pill-line: "#3f3f46"
  diagram-pill-text: "#e4e4e7"
  diagram-subtext: "#b4b4bc"
  code-class: "#4c97f8"
  code-string: "#0fa295"
  code-keyword: "#f47067"
  code-comment: "#8b8b93"
  code-literal: "#8b8cf0"
  code-property: "#e8a06a"
typography:
  display:
    fontFamily: Geist
    fontSize: 64px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: -0.045em
  h2:
    fontFamily: Geist
    fontSize: 40px
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: -0.035em
  h3:
    fontFamily: Geist
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: -0.02em
  lede:
    fontFamily: Geist
    fontSize: 18px
    fontWeight: 400
    lineHeight: 1.6
  body:
    fontFamily: Geist
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.65
  label:
    fontFamily: Geist Mono
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: 0.08em
  button:
    fontFamily: Geist
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.4
  code:
    fontFamily: Geist Mono
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
rounded:
  sm: 8px
  md: 10px
  panel: 12px
  lg: 14px
  full: 999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 48px
  section: 96px
components:
  button-main:
    backgroundColor: "{colors.main-action}"
    textColor: "{colors.on-main-action}"
    rounded: "{rounded.md}"
    typography: "{typography.button}"
  button-secondary:
    backgroundColor: "{colors.surface-hover}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    typography: "{typography.button}"
  nav:
    backgroundColor: "{colors.background}"
    textColor: "{colors.muted}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: 24px
  badge:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    rounded: "{rounded.md}"
    typography: "{typography.label}"
  selected:
    backgroundColor: "{colors.active-background}"
    textColor: "{colors.white}"
  badge-success:
    backgroundColor: "{colors.success-background}"
    textColor: "{colors.success}"
  badge-warning:
    backgroundColor: "{colors.warning-background}"
    textColor: "{colors.warning}"
---

# BYOK Table brand

Source: `mherzog4/xyz` through GitHub — `app/layout.tsx`, `app/global.css`, `app/page.tsx`, and `app/components/nav.tsx` — plus the live mattherzog.xyz homepage and /ooda, viewed on desktop and mobile. `app/tracekit/page.tsx` does not exist; `app/tracekit/landing.html` is the separate TraceKit landing page, whose near-black and amber palette is not used here. Draft rendered for the hero of `landing/pages/homepage/wireframe.html` in `landing/brand/hero.html`; awaiting confirmation.

## Overview

BYOK Table speaks to technical builders who want to own their work and act without waiting on someone else's permission. It should feel direct, technical and honest: calm, quiet and precise, like a well-edited technical notebook. Neutral dark surfaces and plain typography let the reader judge the facts for themselves. Reading areas are spacious, while data stays compact and orderly. When no token applies, choose the plainest option that makes the information clear.

## Colors

mattherzog.xyz is dark only: `app/global.css` sets `color-scheme: dark`, and `app/layout.tsx` sets the browser theme color to `#141414`. The inspected pages define no light theme, and the live site stays dark when the browser prefers light mode. This brand is also dark and does not invent a light palette.

- **primary** `#f4f4f5`: Primary monochrome color: headlines and the inverted main button.
- **main-action** `#f4f4f5`: Main button fill.
- **on-main-action** `#141414`: Text on the main button.
- **ink** `#ececec`: Body text (source --text, also --sh-identifier for code identifiers).
- **muted** `#a1a1aa`: Secondary text, subheads, navigation, captions (source --muted and --sh-sign).
- **background** `#141414`: Page background, inset code blocks (source --bg).
- **surface** `#1c1c1e`: Cards and product panels (source --surface).
- **surface-2** `#1f1f22`: Table header rows and secondary raised areas (source --surface-2).
- **line** `#2a2a2e`: Standard 1px borders and section dividers (source --border).
- **accent** `#60a5fa`: Sparse highlight for selected cells, active items and keyboard focus.
- **dark** `#1b1b1e`: Alternate panel surface for the final CTA, installation panels and diagrams.
- **line-panel** `#323236`: Borders of code blocks, installation panels and diagrams.
- **line-control** `#48484f`: Secondary button and control borders.
- **surface-hover** `#242428`: Hovered controls and secondary buttons.
- **text-secondary** `#d4d4d8`: Secondary navigation and checklist text.
- **active-background** `#172554`: Background of a selected tab or selected cell.
- **accent-hover** `#1e293b`: Background of a hovered control that uses the blue accent.
- **white** `#ffffff`: Text on the active blue background.
- **link-underline** `#71717a`: Decorative underline; never text.
- **link-underline-alt** `#737373`: Alternate underline from the personal homepage; never text.
- **link-underline-hover** `#e5e5e5`: Underline on hover.
- **anchor** `#52525b`: Decorative heading-anchor symbol only; never readable text.
- **selection-source** `#47a3f3`: Original mattherzog.xyz text-selection fill.
- **on-selection-source** `#fefefe`: Original mattherzog.xyz text color on selected text; low contrast, see Do's and Don'ts.
- **success** `#34d399`: Successful result text, icons and borders.
- **success-background** `#0f2922`: Background of a success badge.
- **warning** `#fbbf24`: Warning text, icons and borders.
- **warning-background** `#2b2111`: Background of a warning badge.
- **diagram-edge** `#8a8a94`: Workflow diagram connectors.
- **diagram-pill-line** `#3f3f46`: Border of small diagram labels.
- **diagram-pill-text** `#e4e4e7`: Text of small diagram labels.
- **diagram-subtext** `#b4b4bc`: Secondary text inside diagrams.
- **code-class** `#4c97f8`: Code syntax: classes (source --sh-class).
- **code-string** `#0fa295`: Code syntax: strings (source --sh-string).
- **code-keyword** `#f47067`: Code syntax: keywords; also error text (source --sh-keyword).
- **code-comment** `#8b8b93`: Code syntax: comments, only on background or surface (source --sh-comment).
- **code-literal** `#8b8cf0`: Code syntax: literals (source --sh-jsxliterals).
- **code-property** `#e8a06a`: Code syntax: properties and entities (source --sh-property and --sh-entity).

- Use the off-white primary only for headings and the main actions. Blue is reserved for selection, focus and the one highlighted part of a product visual.
- Body text, muted text, blue accent text and status colors meet WCAG AA on the main background and surfaces.
- Text selection on this landing page uses `accent` `#60a5fa` with `background` `#141414` text.

## Typography

Geist Sans (Google Fonts family `Geist`) is used for all headings, prose, navigation and buttons. Geist Mono is used for code, domains, small section labels, row numbers and provider metadata. Load both from Google Fonts. mattherzog.xyz uses Georgia only for long essay bodies; this landing page uses Geist only.

- **display:** the hero H1. 64px on desktop, always one line at 1440px; 36px on mobile, where it may wrap.
- **h2:** section headings, 40px on desktop and 30px on mobile.
- **h3:** card and chapter headings. Feature chapter headings may scale to 26px, matching the wireframe.
- **lede:** introductions under section headings.
- **body:** paragraphs, answers and list items. Small supporting copy is 14px.
- **label:** uppercase monospace section numbers and metadata labels.
- **button:** buttons and navigation controls.
- **code:** commands, table values and domains.

Note: on the live mattherzog.xyz, the body reports a system sans-serif fallback (Tailwind preflight), although the repository loads Geist and uses Geist Mono for code. The user chose Geist, so this brand applies Geist explicitly.

## Layout

- Content is up to 1200px wide, with 32px gutters on desktop and 16px on screens up to 640px. This is wider than the 42rem reading column of the personal site so the grid is readable.
- Sections have 96px of vertical padding on desktop and 64px on mobile, separated by full-width 1px lines inside the content container.
- Card rows use four equal columns with 16px gaps, two columns on tablets and one on mobile. Reading text is limited to about 65–75 characters per line.
- Dense data grids use compact 40–44px rows. On mobile, keep wide tables inside their own scrolling container or show the most important columns; the page itself must never scroll sideways.
- Touch targets are at least 44px high on coarse pointers.

## Elevation & Depth

- Flat. Depth comes only from tonal steps between background, surface and surface-2, plus crisp 1px borders.
- No drop shadows and no glows. Keyboard focus is a 2px solid accent outline with a 3px offset.
- Hover changes color or border over 120ms. Disable transitions under `prefers-reduced-motion`.

## Shapes

- Code chips and small code blocks: 8px.
- Buttons, badges and inner cells' focus frames: 10px.
- Installation and summary panels: 12px.
- Cards, product visuals, pricing and final CTA: 14px.
- Full pills only for small status badges, if needed. Grid cells meet at square internal divisions, with only the outer product frame rounded.

## Components

- **Logo:** the wordmark "BYOK Table" in Geist, 17px, weight 600, tight tracking. The existing favicon from `mherzog4/byok-grid` (`apps/marketing/src/app/icon.svg`) is saved as `landing/brand/icon.svg`. It is lime green, from the previous marketing style, so keep it as a browser favicon only unless confirmed; do not bring lime into the page.
- **Main button (`button-main`):** off-white fill, dark text, 10px radius, at least 44px high, 0 20px padding. Hover changes the fill to white.
- **Secondary button:** hover-surface fill, off-white text, 1px control border, same size as the main button. Hover turns the border blue. The nav action uses the secondary style, slightly smaller.
- **Line next to the button:** 13–14px muted text, below or beside the buttons.
- **Links:** inherit text color, underlined with the gray underline color and a 0.22em offset. Navigation links are muted without underlines; hover makes them off-white and underlined.
- **Cards:** surface fill, 1px standard line, 14px radius, 24px padding. Title in primary, body in muted.
- **Badges and section labels:** small Geist Mono text. Section labels are uppercase, muted, with wide tracking, like the personal homepage. Status badges pair text with a color and never rely on color alone.
- **Code:** Geist Mono on the dark background, 1px panel border, 8–10px radius.
- **Icons:** simple 1.5px line icons with rounded ends, in muted or current color. Use them sparingly.
- **Images:** real product screenshots, straight-on, not tilted, cropped to the relevant area. Frame them with a 1px border and 14px radius. Always replace stand-ins with real screens before publishing.

### Landing page sections

- **Nav:** a flat row on the page background with a 1px bottom divider. Wordmark on the left, muted links in the middle-right, secondary action at the far right. On mobile, the wordmark and action share the first row and the four links sit on a second row.
- **Hero:** centered, as locked. Large off-white one-line headline on desktop, muted subhead, then the three checklist items with small plain check marks. Buttons are centered with the reassurance line beneath. Below sits a wide, flat product frame showing the enrichment grid, with the waterfall column distinguished by a thin blue outline.
- **How it works:** left-aligned section heading above four cards. Each card has a cropped product image at the top, a monospace step number, a title and muted body text. Commands are monospace.
- **Promise strip:** a compact row bounded by 1px top and bottom lines, with four columns divided by vertical hairlines. No filled cards needed. On mobile it becomes a single column separated by horizontal lines.
- **Features:** four alternating chapters. Text occupies about five columns and the product image about seven, with 64px between them. Each chapter starts with its monospace number and is separated from the next by a hairline. Mobile stacks text above the image.
- **Comparison:** a left-aligned table with wrapping text, a surface-2 header and 1px row dividers. The BYOK Table column sits on surface with off-white text; the DIY column uses muted text. The honest closing note is smaller muted text. On mobile each row stacks into a labeled block.
- **Pricing:** one centered card, up to 720px wide, on surface with a 1px border. Price text is Geist and tabular; limitations are separated by a hairline, above the same two buttons and the reassurance line.
- **FAQ:** a two-column desktop layout with the heading on the left and the accordion on the right, within a 1000px reading area; one column on mobile. Questions are separated by 1px lines and use simple plus/minus markers. Answers are muted.
- **Final CTA:** a centered banner on the alternate dark panel, with a 1px border and 14px radius, the headline, body and both buttons. The product visual sits below the actions inside the same frame. No gradient or glowing background.
- **Footer:** a 1px top line, the wordmark on the left, and muted links on the right in 14px text. Links wrap on mobile.
- **Not on this page:** trust line, bento, numbers and testimonials are intentionally absent. If added later, use the same flat surfaces, hairlines and tabular numbers, and only real content.

### CSS starter

```css
:root {
  color-scheme: dark;
  --color-primary: #f4f4f5;
  --color-main-action: #f4f4f5;
  --color-on-main-action: #141414;
  --color-ink: #ececec;
  --color-muted: #a1a1aa;
  --color-background: #141414;
  --color-surface: #1c1c1e;
  --color-surface-2: #1f1f22;
  --color-line: #2a2a2e;
  --color-accent: #60a5fa;
  --color-dark: #1b1b1e;
  --color-line-panel: #323236;
  --color-line-control: #48484f;
  --color-surface-hover: #242428;
  --color-text-secondary: #d4d4d8;
  --color-active-background: #172554;
  --color-accent-hover: #1e293b;
  --color-white: #ffffff;
  --color-link-underline: #71717a;
  --color-link-underline-alt: #737373;
  --color-link-underline-hover: #e5e5e5;
  --color-anchor: #52525b;
  --color-selection-source: #47a3f3;
  --color-on-selection-source: #fefefe;
  --color-success: #34d399;
  --color-success-background: #0f2922;
  --color-warning: #fbbf24;
  --color-warning-background: #2b2111;
  --color-diagram-edge: #8a8a94;
  --color-diagram-pill-line: #3f3f46;
  --color-diagram-pill-text: #e4e4e7;
  --color-diagram-subtext: #b4b4bc;
  --color-code-class: #4c97f8;
  --color-code-string: #0fa295;
  --color-code-keyword: #f47067;
  --color-code-comment: #8b8b93;
  --color-code-literal: #8b8cf0;
  --color-code-property: #e8a06a;
  /* Original names from mherzog4/xyz/app/global.css */
  --bg: var(--color-background);
  --surface: var(--color-surface);
  --surface-2: var(--color-surface-2);
  --border: var(--color-line);
  --text: var(--color-ink);
  --text-strong: var(--color-primary);
  --muted: var(--color-muted);
  --sh-class: var(--color-code-class);
  --sh-identifier: var(--color-ink);
  --sh-sign: var(--color-muted);
  --sh-string: var(--color-code-string);
  --sh-keyword: var(--color-code-keyword);
  --sh-comment: var(--color-code-comment);
  --sh-jsxliterals: var(--color-code-literal);
  --sh-property: var(--color-code-property);
  --sh-entity: var(--color-code-property);

  --font-sans: "Geist", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "Geist Mono", ui-monospace, SFMono-Regular, monospace;
  --text-display: 64px;
  --weight-display: 600;
  --leading-display: 1.1;
  --tracking-display: -0.045em;
  --family-display: var(--font-sans);
  --text-h2: 40px;
  --weight-h2: 600;
  --leading-h2: 1.15;
  --tracking-h2: -0.035em;
  --family-h2: var(--font-sans);
  --text-h3: 20px;
  --weight-h3: 600;
  --leading-h3: 1.3;
  --tracking-h3: -0.02em;
  --family-h3: var(--font-sans);
  --text-lede: 18px;
  --weight-lede: 400;
  --leading-lede: 1.6;
  --tracking-lede: normal;
  --family-lede: var(--font-sans);
  --text-body: 16px;
  --weight-body: 400;
  --leading-body: 1.65;
  --tracking-body: normal;
  --family-body: var(--font-sans);
  --text-label: 12px;
  --weight-label: 400;
  --leading-label: 1.4;
  --tracking-label: 0.08em;
  --family-label: var(--font-mono);
  --text-button: 14px;
  --weight-button: 500;
  --leading-button: 1.4;
  --tracking-button: normal;
  --family-button: var(--font-sans);
  --text-code: 13px;
  --weight-code: 400;
  --leading-code: 1.5;
  --tracking-code: normal;
  --family-code: var(--font-mono);
  --radius-sm: 8px;
  --radius-md: 10px;
  --radius-panel: 12px;
  --radius-lg: 14px;
  --radius-full: 999px;
  --space-xs: 4px;
  --space-sm: 8px;
  --space-md: 16px;
  --space-lg: 24px;
  --space-xl: 48px;
  --space-section: 96px;
  --content-width: 1200px;
  --gutter: 32px;
}

@media (max-width: 640px) {
  :root {
    --text-display: 36px;
    --text-h2: 30px;
    --text-lede: 16px;
    --space-section: 64px;
    --gutter: 16px;
  }
}
```

## Do's and Don'ts

- Do use Geist Sans for reading and Geist Mono for code, labels and data metadata.
- Do separate content with crisp 1px borders and use tabular numbers (`font-variant-numeric: tabular-nums`) for counts, prices, row numbers and limits.
- Do keep the page dark, flat and mostly monochrome, using blue only for selection and focus.
- Do keep the hero H1 on one line on desktop.
- Don't use generic SaaS gradients, neon glows, glassmorphism, floating 3D mockups or decorative background patterns.
- Don't carry the mattherzog.xyz SVG drop-shadow glow on active diagram nodes into this page.
- Don't use lime from the existing favicon or the amber identity of the separate TraceKit page.
- Don't use `link-underline`, `link-underline-alt` or `anchor` for readable text; they are decorative only.
- Don't copy the original selection pair, `on-selection-source` (#fefefe) on `selection-source` (#47a3f3): its contrast is 2.67:1. Use dark background text on the blue accent instead.
- Don't put `code-comment` text on the active blue background (4.35:1). Use it only for code comments on the main background or surface.
- Don't use heavy weights (700+) or invent testimonials, logos or benchmarks.

### Prompt for any agent

> Design BYOK Table pages to feel direct, technical, honest and calm, matching the dark editorial look of mattherzog.xyz. Use Geist Sans for headings and prose with tightly tracked semibold headings, and Geist Mono for code, labels and metadata. The page background is charcoal #141414, panels are #1c1c1e, text is #ececec with #f4f4f5 headings, secondary text is #a1a1aa, and 1px borders are #2a2a2e; main buttons are solid off-white, and blue #60a5fa appears only for selection and focus. Use flat surfaces with 8–14px corners and tabular numbers, keep the desktop hero headline on one line, preserve all locked copy, and never add gradients, neon glows or decorative effects.
