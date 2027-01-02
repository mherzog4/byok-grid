# ADR 0065: BYOK Table rebrand

- Status: Accepted
- Date: 2027-01-02

## Context

The product name changes from BYOK Grid to BYOK Table. Existing deployments
already store encrypted credentials, SQLite files, Helm releases, Compose
volumes, webhook consumers, and signed connector registries under the previous
identifiers. A blind rename would make stored credentials undecryptable and
would orphan operator data.

## Decision

Visible product copy, package names, CLI/MCP binaries, container image names,
the Helm chart path, and the marketing base path use **BYOK Table**. Runtime
configuration prefers `BYOK_TABLE_*` and falls back to `BYOK_GRID_*` when the
new value is absent or empty. The master-key set is resolved together so an
empty new default cannot mask a legacy key.

The following persisted and cryptographic identifiers stay unchanged:

- AES-GCM additional authenticated data `byok-grid:v1:workspace:...`
- Connector registry signing context `BYOK_GRID_CONNECTOR_REGISTRY_V1`
- Trust key ID `byok_grid_reference_2026`
- Versioned hash domains for invitations, bulk-run selection, purge preview,
  and template import
- Applied PostgreSQL migrations, schema `byok_grid_private`, roles
  `byok_grid_web` / `byok_grid_worker`, and database `byok_grid`
- Local owner identity `local-owner@byok-grid.invalid`
- ClickHouse default database `byok_grid_analytics`
- Prometheus metric names `byok_grid_*`
- Hatchet worker identity `byok-grid-workflow-worker`
- Release verification markers such as `BYOK_GRID_IMAGE_SMOKE_READY`

Compatibility shims:

- CLI binaries `byok-grid`, `byok-grid-mcp`, and
  `byok-grid-airbyte-destination` remain aliases
- Template kind `byok-grid.template` is still accepted
- Outbound webhooks and the connector runner send and accept both
  `x-byok-table-*` and `x-byok-grid-*` headers
- Implicit SQLite defaults use `file:./data/byok-table.sqlite`, or the legacy
  file when only that file exists; both files present is an error
- Compose keeps the previous volume names `byok-grid_*` so existing local data
  remains mounted
- Browser hidden-column preferences migrate from `byok-grid:hidden-columns:`

## Upgrade notes

1. Keep existing `BYOK_GRID_*` environment files working, or rename them to
   `BYOK_TABLE_*`. Do not set an empty new master key beside a populated legacy
   key.
2. Existing SQLite files named `byok-grid.sqlite` continue to open when
   `SQLITE_DATABASE_URL` still points at them, including preserved quickstart
   `.env` files.
3. Existing Helm releases should upgrade with
   `--set nameOverride=byok-grid` and the previous secret name/key values
   (`byok-grid-secrets`, `byok-grid-master-key`,
   `byok-grid-additional-master-keys`) because Deployment selectors are
   immutable.
4. New GHCR images publish as `ghcr.io/mherzog4/byok-table-*`. Old image names
   remain on previous releases.
5. Marketing moves from `/byok-grid` to `/byok-table`. Direct Pages URLs under
   `/byok-grid` redirect to the new path. Cloudflare Pages should build with
   `npm ci && npm run build:marketing`.
6. GitHub release publishers continue to pin `mherzog4/byok-grid` until the
   repository itself is renamed.

## Consequences

Operators can upgrade without rewriting ciphertext or recreating databases.
New installs use the BYOK Table names. Historical ADRs, release notes, and
evidence records keep the names that were accurate when they were written.
