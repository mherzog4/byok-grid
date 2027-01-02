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

Alchemy keeps profile credentials outside the repository. Use an account-owned,
scoped API token. Do not use a Cloudflare Global API Key. Use separate preview
and production tokens.

### Cloudflare token permissions

Use the current Cloudflare Developer Platform role names and restrict every
token to the one target account:

- **Preview create and destroy:** grant **Admin** at the **Workers product**
  scope. Each preview stage creates and later deletes its own Worker. Do not
  grant a zone permission. Preview declares `domain: null` and uses only its
  `workers.dev` URL.
- **Production first create or delete:** grant **Admin** at the **Workers
  product** scope in the production account, plus **Zone > Zone > Read** and
  **Zone > Workers Routes > Write** for only the zone that contains
  `BYOK_TABLE_MARKETING_DOMAIN`. Creation must find the zone, and deletion must
  remove the domain route.
- **Production updates after the Worker exists:** **Editor** for the production
  Worker is sufficient when the domain connection does not change. To add,
  change, or remove the custom domain, also grant **Zone > Zone > Read** and
  **Zone > Workers Routes > Write** for only the target zone. Cloudflare does
  not currently support per-Worker roles for Custom Domains.
- Static assets use the Worker deployment permission. There is no separate
  static-assets token permission. A Durable Object also has no separate role;
  its access follows the Worker that implements it.

This stack uses local Alchemy state and needs no Secrets Store permission. If an
operator separately bootstraps Alchemy's optional Cloudflare state backend with
`npx alchemy state bootstrap --backend cloudflare`, that bootstrap token needs
**Admin** at the **Workers product** scope and **Account Secrets Store Edit** in
the target account. Add **Zone > Workers Routes > Write** only if the state
store itself uses a custom domain. Secrets bound to a Worker must include the
`workers` secret scope. The marketing stack does not select this remote backend.

Official references:

- [Cloudflare Developer Platform roles and scopes](https://developers.cloudflare.com/workers/authorization/)
- [Cloudflare Workers roles and permissions](https://developers.cloudflare.com/workers/authorization/workers/)
- [Cloudflare Durable Objects roles and permissions](https://developers.cloudflare.com/workers/authorization/durable-objects/)
- [Cloudflare Secrets Store access control](https://developers.cloudflare.com/secrets-store/access-control/)
- [Cloudflare Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
- [Alchemy state stores](https://alchemy.run/state-store/)

Do not provide these values to this profile:

- `SQLITE_DATABASE_URL` or `SQLITE_AUTH_TOKEN`;
- `BYOK_TABLE_MASTER_KEY`;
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
page, `og.png` PNG file, `robots.txt`, `sitemap.xml`, and `_headers` security
policy for every route. The marketing app is built with `basePath: "/byok-table"`,
so asset URLs in the HTML are prefixed. The marketing build then copies the
export into `apps/marketing/out/byok-table` for hosts that publish the directory
at the origin root.

Continue to use `npm run dev:marketing` for normal local browser development.
To exercise the exported files through Alchemy's local Cloudflare Worker
emulator instead, run:

```text
npm run alchemy:dev -- --stage local
```

Open <http://127.0.0.1:8788/byok-table>, run the same static smoke checks, and
stop the process with `Ctrl+C`. Confirm that `/byok-table/og.png` returns
`Content-Type: image/png`. Dev mode uses `.alchemy` local state, local workerd,
and no Cloudflare profile or cloud resources.

## Preview stage

Use one `pr-<number>` stage for a reviewed pull request:

```text
npm run alchemy:plan -- --stage pr-82 --profile byok-grid-preview
npm run alchemy:deploy -- --stage pr-82 --profile byok-grid-preview
```

`alchemy:plan` runs with `--no-input` and does not apply cloud changes. The
stack uses Alchemy's local state, so a first plan cannot bootstrap a Cloudflare
state Worker or Secrets Store. The deploy command calculates the plan again and
asks for approval. Repository scripts do not use `--yes`.

Run plan, deploy, and destroy from the same checkout with the same `.alchemy`
directory. Back up that directory before a production change. If it is lost,
Alchemy loses the resource identity that it needs for safe updates and destroy.
Do not run concurrent deploys for one stage with this local state profile.

A preview stage uses its generated `workers.dev` URL. The stack passes
`domain: null` for every stage without a production domain. This explicitly
detaches an old custom domain. The stack ignores
`BYOK_TABLE_MARKETING_DOMAIN` for every stage except `prod`, so a preview cannot
attach the production domain.

Run the live smoke check after deployment:

1. Confirm that `/byok-table`, `/byok-table/robots.txt`,
   `/byok-table/sitemap.xml`, and `/byok-table/og.png` return `200`.
2. Confirm that `/byok-table/og.png` returns `Content-Type: image/png`.
3. Confirm that an unknown path returns the static `404.html` response.
4. Confirm that the headers in `apps/marketing/public/_headers` are present.
5. Confirm that no product API route is present.
6. Confirm that the preview URL does not use the production domain.

Destroy the preview when it is no longer needed:

```text
npm run alchemy:destroy -- --stage pr-82 --profile byok-grid-preview
```

Review the deletion plan and approve it interactively. A later plan for the same
stage must show a new create operation.

## Production stage

Set `BYOK_TABLE_MARKETING_DOMAIN` to a hostname without a protocol or path. It is
public deployment configuration, not a secret. Then use only the `prod` stage:

```text
export BYOK_TABLE_MARKETING_DOMAIN=www.example.com
export NEXT_PUBLIC_SITE_URL=https://www.example.com
npm run alchemy:plan -- --stage prod --profile byok-grid-prod
npm run alchemy:deploy -- --stage prod --profile byok-grid-prod
```

`NEXT_PUBLIC_SITE_URL` sets canonical, Open Graph, robots, sitemap, and JSON-LD
URLs. If it is absent, the marketing app uses
`https://mattherzog.xyz/byok-table`. The Alchemy stack passes both public URL variables as
explicit build inputs. Their values are part of the build memo hash, so a URL
change rebuilds the exported metadata. These variables are public and must not
contain secrets.

Do not destroy production as a rollback method. To roll back, check out the
last reviewed commit, plan it against `prod`, deploy it, and repeat the live
smoke check. If an operator uses a Cloudflare version rollback during an
incident, run the next Alchemy plan to reconcile state.

## CI boundary

CI type-checks the stack, builds the static site, and verifies its files. CI has
no Cloudflare credentials and does not run plan, deploy, or destroy. Tests also
verify that the stack uses local state, passes the public URL build inputs,
explicitly detaches preview domains, and has no `Cloudflare.state()` call. There
is no automatic preview or production deployment workflow.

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
