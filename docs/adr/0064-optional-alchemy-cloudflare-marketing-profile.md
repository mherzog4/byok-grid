# ADR 0064: Optional Alchemy Cloudflare marketing profile

- Status: Accepted
- Date: 2026-12-03

## Context

BYOK Grid supports a static public marketing site, a SQLite-first product, and
optional self-hosted deployment paths. Issue 82 asks for an Alchemy Cloudflare
profile without making Cloudflare mandatory or moving durable application
state.

A full product Worker would not support the existing local SQLite file, WAL,
migration, backup, maintenance, and long-running workflow worker topology. An
edge proxy would also change request trust, caching, limits, headers, and
failure handling. Both choices are larger than the required optional profile.

## Decision

The repository defines one optional Alchemy stack for the static marketing site
only. It builds `apps/marketing`, publishes `apps/marketing/out` as assets-only
Cloudflare Worker static assets, and uploads no custom Worker program.

Preview stages use generated `workers.dev` URLs. Only the exact `prod` stage can
attach `BYOK_GRID_MARKETING_DOMAIN`. Local dev uses local Alchemy state and
workerd; live stages use the Cloudflare state store. Deploy and destroy scripts
remain interactive and do not contain `--yes`. CI type-checks and builds the
profile without credentials and without deployment.

### Data authority

Cloudflare owns only public marketing files and live Alchemy infrastructure
state. Local emulation state stays in the ignored `.alchemy` directory. SQLite
or remote libSQL remains the sole authority for workspaces, credentials,
workflow graphs, run state, and connector data. Cloudflare D1 is not a
substitute for that contract. Destroying this stack cannot delete product data.

The profile receives no database URL, BYOK master key, Hatchet credential,
connector credential, provider key, or tenant data. Cloudflare can receive
public request metadata and any logs that the operator enables.

### Portability

Docker, Compose, Helm, Vercel, and other self-hosted paths remain unchanged.
Alchemy and Cloudflare are optional. This profile does not change the default
topology or the stable release boundary in ADR 0063.

The static export and `_headers` file are portable build artifacts. The Alchemy
stack is a provider adapter around those files, not application workflow logic.

### Cost

Assets-only Cloudflare requests did not invoke Worker code when this decision
was made. Operators must still review current Cloudflare and Alchemy terms,
limits, and prices before use. DNS, custom domains, logs, retained versions,
state resources, and future Worker execution can add cost.

Preview stages create separate resources. Operators must destroy unused preview
stages and monitor account limits.

### Rollback

The normal rollback is to deploy the last reviewed commit to `prod`, then run
the live static-site smoke check. Stack destruction is not rollback. A direct
Cloudflare version rollback is an incident action; the next Alchemy plan must
reconcile the declared stack and stored state.

Alchemy state is infrastructure state, not product data. Operators must protect
and back up the state access path so that resources can be identified and
removed.

## Unsupported features

This profile does not support:

- `apps/web` or product API routes on Cloudflare Workers;
- local SQLite files, WAL, migrations, backup, restore, or maintenance on
  Workers;
- Cloudflare D1 as product authority;
- workflow workers, connectors, Hatchet, connector-runner, Airbyte, or
  ClickHouse on Workers;
- SSR, ISR, Server Actions, or dynamic product routes;
- a Cloudflare product proxy, cache, or authentication boundary;
- automatic preview or production deployment from GitHub Actions.

## Consequences

- Maintainers can create and remove isolated static preview stages manually.
- Production can use a Cloudflare custom domain without exposing it to preview
  stages.
- The marketing build must remain compatible with Next.js static export.
- Security headers move from the Next.js runtime configuration to the portable
  `_headers` artifact and are checked in CI.
- Alchemy beta API changes can break this optional adapter independently of the
  product. Exact dependency pins and type checks make that change explicit.
