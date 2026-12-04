# Optional Alchemy Cloudflare marketing profile

This profile publishes only the static files from `apps/marketing`. It does not
publish or proxy `apps/web`. It has no database, BYOK key, Hatchet,
workflow-worker, or connector binding.

The profile uses Alchemy `2.0.0-beta.87`. This is an exact pin. Beta 88 was the
current package when this profile was added, but its published dependency tree
mixed Effect 4.2 requirements with `@distilled.cloud/*` Effect 4.1 peer
requirements. Beta 87 and Effect 4.1.7 install with one consistent peer graph.

## Prerequisites

Use the Node.js and npm versions from `package.json`. Create separate Alchemy
profiles for preview and production:

```text
npx alchemy profile create byok-grid-preview
npx alchemy profile edit --profile byok-grid-preview --add Cloudflare
npx alchemy profile create byok-grid-prod
npx alchemy profile edit --profile byok-grid-prod --add Cloudflare
```

Alchemy keeps profile credentials outside the repository. Use a scoped API
token. Do not use a Cloudflare Global API Key. Give the token only the Worker,
static asset, domain, and Alchemy state permissions that this profile needs.

Do not provide these values to this profile:

- `SQLITE_DATABASE_URL` or `SQLITE_AUTH_TOKEN`;
- `BYOK_GRID_MASTER_KEY`;
- Hatchet credentials;
- connector credentials or provider keys.

## Static checks

These checks need no Cloudflare account or credentials:

```text
npm run alchemy:typecheck
npm run build:marketing
npm run marketing:verify-static
```

The final command proves that the export contains the home page, static 404
page, Open Graph image, `robots.txt`, `sitemap.xml`, and `_headers` security
policy for every route.

Continue to use `npm run dev:marketing` for normal local browser development.
To exercise the exported files through Alchemy's local Cloudflare Worker
emulator instead, run:

```text
npm run alchemy:dev -- --stage local
```

Open <http://127.0.0.1:8788>, run the same static smoke checks, and stop the
process with `Ctrl+C`. Dev mode uses `.alchemy` local state, local workerd, and
no Cloudflare profile or cloud resources.

## Preview stage

Use one `pr-<number>` stage for a reviewed pull request:

```text
npm run alchemy:plan -- --stage pr-82 --profile byok-grid-preview
npm run alchemy:deploy -- --stage pr-82 --profile byok-grid-preview
```

The deploy command shows the plan and asks for approval. Repository scripts do
not use `--yes`. A preview stage uses its generated `workers.dev` URL. The stack
ignores `BYOK_GRID_MARKETING_DOMAIN` for every stage except `prod`, so a preview
cannot attach the production domain.

Run the live smoke check after deployment:

1. Confirm that `/`, `/robots.txt`, `/sitemap.xml`, and the exported Open Graph
   image return `200`.
2. Confirm that an unknown path returns the static `404.html` response.
3. Confirm that the headers in `apps/marketing/public/_headers` are present.
4. Confirm that no product API route is present.
5. Confirm that the preview URL does not use the production domain.

Destroy the preview when it is no longer needed:

```text
npm run alchemy:destroy -- --stage pr-82 --profile byok-grid-preview
```

Review the deletion plan and approve it interactively. A later plan for the same
stage must show a new create operation.

## Production stage

Set `BYOK_GRID_MARKETING_DOMAIN` to a hostname without a protocol or path. It is
public deployment configuration, not a secret. Then use only the `prod` stage:

```text
export BYOK_GRID_MARKETING_DOMAIN=www.example.com
export NEXT_PUBLIC_SITE_URL=https://www.example.com
npm run alchemy:plan -- --stage prod --profile byok-grid-prod
npm run alchemy:deploy -- --stage prod --profile byok-grid-prod
```

`NEXT_PUBLIC_SITE_URL` sets canonical, Open Graph, robots, and sitemap URLs. If
it is absent, the marketing app keeps the existing Vercel production URL as a
compatibility fallback.

Do not destroy production as a rollback method. To roll back, check out the
last reviewed commit, plan it against `prod`, deploy it, and repeat the live
smoke check. If an operator uses a Cloudflare version rollback during an
incident, run the next Alchemy plan to reconcile state.

## CI boundary

CI type-checks the stack, builds the static site, and verifies its files. CI has
no Cloudflare credentials and does not run plan, deploy, or destroy. There is no
automatic preview or production deployment workflow.

A future manual workflow must use `workflow_dispatch`, an approved GitHub
Environment, an exact commit SHA, pinned actions, and explicit stage input. It
is not part of this profile.

## Unsupported features

This profile does not support:

- `apps/web`, product API routes, SSR, ISR, or Server Actions on Workers;
- local SQLite files, WAL, migrations, backup, restore, or maintenance on
  Workers;
- Cloudflare D1 as product data authority;
- `apps/workflow-worker`, connector execution, Hatchet, connector-runner,
  Airbyte, or ClickHouse on Workers;
- a Cloudflare proxy, cache, or authentication layer in front of the product;
- automatic PR or production deployment.

See
[`docs/adr/0064-optional-alchemy-cloudflare-marketing-profile.md`](adr/0064-optional-alchemy-cloudflare-marketing-profile.md)
for the authority, portability, cost, and rollback decision.
