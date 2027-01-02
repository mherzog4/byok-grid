# Marketing site

The public BYOK Table marketing site lives in `apps/marketing`. It is a separate
static-first Next.js application with no database, authentication, email, or
access to the self-hosted product's secrets. It loads Google Analytics 4
(`G-HL9MPBDDRB`) through the official `gtag.js` snippet and records `cta_click`
and `section_view` events for the landing page.

## Local development

From the repository root:

```text
npm run dev:marketing
```

Open <http://localhost:3001/byok-table>. The app uses static export and
`basePath: "/byok-table"`, so it has no `next start` command. Next.js prefixes
routes and assets with `/byok-table` but still writes `index.html` at the root of
`apps/marketing/out`, then copies that tree to `apps/marketing/out/byok-table`
so static hosts can serve the prefixed asset URLs. Validate
the production output with:

```text
npm run build:marketing
npm run marketing:verify-static
npm run lint --workspace=@byok-table/marketing
npm run typecheck --workspace=@byok-table/marketing
```

## Vercel project

Import `mherzog4/byok-table` as a new Vercel project and set **Root Directory**
to `apps/marketing`. Vercel detects the Next.js and Turborepo configuration,
uses the repository lockfile, and isolates this app's preview and production
deployments from the self-hosted product app.

The site requires no secret environment variables. Canonical, Open Graph, and
JSON-LD URLs default to `https://mattherzog.xyz/byok-table`. Set the
provider-neutral `NEXT_PUBLIC_SITE_URL` when a host needs an explicit canonical
origin. Vercel's `NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL` remains a
compatibility fallback. The Open Graph image is the static `public/og.png`
asset, published at `https://mattherzog.xyz/byok-table/og.png`. The checked-in
`vercel.json` keeps the security headers that the former runtime Next.js header
configuration supplied.

Use Vercel's ordinary Git integration:

- pull requests create marketing-site preview deployments;
- a protected `main` build creates the production deployment;
- configure a custom domain on the marketing project only;
- do not attach the SQLite database, BYOK master key, Hatchet credentials, or
  connector keys to this project.

## Optional Cloudflare profile

The repository also provides a manual Alchemy profile that publishes the same
static export as assets-only Cloudflare Worker static assets. See
[`docs/ALCHEMY_CLOUDFLARE.md`](ALCHEMY_CLOUDFLARE.md) for profiles, preview and
production stages, smoke checks, teardown, and unsupported features.

The Alchemy path is independent from Vercel. CI checks it without Cloudflare
credentials and does not deploy it. Preview stages cannot attach the production
domain.

The local-first application remains self-hosted. Neither marketing host must
proxy product API routes.
