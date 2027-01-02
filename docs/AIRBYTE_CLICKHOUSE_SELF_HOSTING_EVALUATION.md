# Airbyte and ClickHouse self-hosting evaluation

- Research snapshot: 2026-12-07
- Decision scope: optional self-hosted modules for BYOK Table
- Default authority: SQLite or remote libSQL

## Executive decision

BYOK Table must keep SQLite or remote libSQL as the sole authority for product
state. Airbyte and ClickHouse must not be required for core writes, workflow
execution, authorization, credentials, ingestion acknowledgements, or workspace
erasure.

The decisions are different for the two systems:

| System                                | Decision                                                                                | Reason                                                                                                                                                                                                                                                 |
| ------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Self-hosted Airbyte platform          | **Do not integrate now. Reconsider later only as a user-owned external service.**       | The current BYOK Table destination already supports bulk ingestion from Airbyte. Bundling the platform would add a Kubernetes control plane, a database, object storage, secret storage, connector job pods, upgrades, and an ELv2 licensing boundary. |
| BYOK Table Airbyte destination        | **Keep now.**                                                                           | It is a small, separate MIT-licensed image. It uses the public Airbyte protocol and the provider-neutral BYOK Table push-ingestion API. It does not require the Airbyte platform in the core stack.                                                    |
| Self-hosted ClickHouse                | **Keep now as an optional derived analytics module. Do not make it a default service.** | The repository has a separate projector, a strict event allowlist, and independent leases. The table is designed for rebuild, but the rebuild operation is not yet verified. This design isolates analytical scans without changing authority.         |
| Bundled production ClickHouse cluster | **Do not integrate.**                                                                   | BYOK Table should ship the projector contract, not operate an operator-owned analytical database. Production topology, replication, Keeper, storage, backup, retention, TLS, and upgrades remain operator duties.                                      |

This decision preserves the small default stack. It also preserves a path for
large ingestion catalogs and large analytical histories when a user has proved
that need.

## Decision matrix

Scores are relative to the BYOK Table default. `Low` is favorable for burden and
risk. `High` is favorable for user value and fit.

| Criterion                     | SQLite/libSQL only                                                             | User-owned Airbyte plus BYOK destination                                                                             | Optional ClickHouse projector                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Primary user value            | High for grid work, workflows, built-in HTTPS sources, CSV, and push ingestion | High when users need many scheduled source connectors                                                                | High when event history makes analytical scans expensive                                                  |
| Fit with current seam         | Native                                                                         | High; the destination and push API already exist                                                                     | High; the projector and outbox leases already exist                                                       |
| License fit                   | Native repository license                                                      | Mixed; BYOK destination is MIT, but the Airbyte platform is ELv2                                                     | High; ClickHouse is Apache-2.0                                                                            |
| Default install burden        | Low                                                                            | High                                                                                                                 | Low when disabled; medium to high when enabled                                                            |
| Runtime resource floor        | Low                                                                            | High; Airbyte recommends at least 4 CPUs and 8 GB RAM for normal local use                                           | Workload-dependent; official guidance says total memory should not be below 8 GB even for low data volume |
| Extra stateful systems        | None                                                                           | Airbyte database, storage, secrets, and orchestration state                                                          | ClickHouse data, metadata, backups, and optional Keeper state for replicated topology                     |
| Core-write dependency         | None                                                                           | Must remain none                                                                                                     | Must remain none                                                                                          |
| Failure isolation             | Native                                                                         | Good only if Airbyte calls the push API and BYOK Table does not call Airbyte in a core write path                    | Good in the current projector design                                                                      |
| Secret exposure               | One BYOK Table credential store                                                | Airbyte stores source credentials and the BYOK endpoint token                                                        | Projector can access the SQLite/libSQL analytics outbox and receives ClickHouse credentials               |
| PII duplication               | No new system                                                                  | Potentially high because source records pass through connector pods; Airbyte also stores control-plane data and logs | Low in the current allowlisted metrics schema                                                             |
| Backup and erasure scope      | One authoritative store                                                        | Adds Airbyte configuration, state, logs, and possible staged copies                                                  | Adds derived rows, ClickHouse backups, and merge-delayed physical deletion                                |
| Upgrade burden                | BYOK Table and SQLite/libSQL only                                              | High; platform, chart, `abctl`, connectors, and storage migrations can change independently                          | Medium to high; ClickHouse has frequent releases and requires tested upgrades                             |
| Multi-architecture confidence | BYOK Table release images cover `amd64` and `arm64`                            | Must be checked for the platform and for each connector image                                                        | Official server images support `amd64` and constrained `arm64` CPUs                                       |
| Recommended status            | **Default now**                                                                | **Platform later; destination now**                                                                                  | **Optional projector now**                                                                                |

## Current BYOK Table boundaries

### SQLite/libSQL is authoritative

[ADR 0035](adr/0035-sqlite-first-application-core.md) makes SQLite the default
and authoritative application database. Remote libSQL is an optional deployment
mode. The database owns credentials, table data, workflow definitions, run
state, schedules, audit records, outbox events, and deletion receipts.

The default Compose profile starts a migration job, the web process, and the
workflow worker with one shared SQLite volume. Airbyte and ClickHouse are not in
the `app` profile. See [`docker-compose.yml`](../docker-compose.yml) and the
[self-hosting guide](SELF_HOSTING.md).

A module can be optional only when all of these rules stay true:

1. No authoritative product transaction can wait for an optional remote call.
   A projector can still create short, bounded SQLite writer contention when it
   claims or completes work.
2. A module cannot become the authority for authorization, idempotency, current
   row state, workflow state, spend limits, or deletion.
3. The module must use a bounded interface with least-privilege credentials.
4. The module must have an independent health, retry, upgrade, and backup path.
5. BYOK Table must continue to work when the module is absent or unavailable.

### Airbyte destination seam

[ADR 0023](adr/0023-token-scoped-push-ingestion.md) defines a provider-neutral
push API. Each endpoint is table-scoped. BYOK Table stores only the token digest.
The API commits the accepted batch, staged records, and an outbox event in one
SQLite/libSQL transaction. The worker applies the batch later.

The current Airbyte destination is a separate MIT-licensed image. It implements
`spec`, `check`, and `write` without importing or shipping the Airbyte platform.
It maps each stream to a table-scoped endpoint. It denies redirects, bounds
responses, retries transient requests, polls the batch status, and emits an
Airbyte `STATE` message only after prior BYOK Table batches succeed. See the
[destination guide](../packages/airbyte-destination/README.md),
[`destination.ts`](../packages/airbyte-destination/src/destination.ts), and
[`client.ts`](../packages/airbyte-destination/src/client.ts).

This seam is sufficient for the main Airbyte use case: a user-owned Airbyte
source catalog can load records into BYOK Table without database access.

One durability gap needs a separate fix before a strong production support
claim. The guide asks for an idempotency key that is stable for a sync job,
stream, and slice. The current writer creates a random in-process sync ID and a
process-local sequence. A destination restart before `STATE` acknowledgement
can submit the same records with a different key. Stable row keys limit duplicate
rows, but repeated row mutations or automations are still possible. See
[`destination.ts`](../packages/airbyte-destination/src/destination.ts) and the
[push-ingestion guide](PUSH_INGESTION.md).

### Analytics-projector seam

[ADR 0024](adr/0024-optional-clickhouse-analytics-projection.md) defines
ClickHouse as a derived event projection. The current implementation claims a
strict allowlist of terminal outbox events with analytics-specific lease fields.
These fields are independent from workflow dispatch fields. See
[`analytics-policy.ts`](../packages/domain/src/analytics-policy.ts) and
[`sqlite/analytics.ts`](../packages/db/src/sqlite/analytics.ts).

The projected schema contains opaque identifiers, event types, outcomes, error
codes, and bounded counts. It does not contain credentials, prompts, provider
responses, source records, cell values, webhook bodies, or arbitrary outbox
payloads. The projector writes `JSONEachRow` through the ClickHouse HTTP
interface. It uses a dedicated credential, denies redirects, limits response
size, and uses a 30-second request timeout. See
[`clickhouse.ts`](../apps/analytics-projector/src/clickhouse.ts).

If ClickHouse fails, the projector records a sanitized error and a retry time in
SQLite. Core work does not wait for a ClickHouse network response. Projector
claim, completion, and retry operations still use short SQLite write
transactions, so they can cause bounded writer contention. A workspace purge
also completes in SQLite before the projector attempts derived-row erasure. See
[`projector.ts`](../apps/analytics-projector/src/projector.ts),
[ADR 0033](adr/0033-previewed-workspace-purge-and-cross-system-erasure.md), and
[ADR 0050](adr/0050-analytics-projector-lifecycle.md).

Some earlier accepted ADRs still use PostgreSQL wording. ADR 0035 is the later
storage-authority decision and controls the current implementation. A follow-up
documentation issue should mark the old storage text as amended or superseded.

## Airbyte evaluation

### User value

Airbyte Core gives a user a catalog of source and destination connectors,
scheduled connections, schema discovery, state checkpoints, and APIs. Airbyte
runs connector methods as workload pods. A sync pod runs the source,
destination, and Airbyte orchestration or bookkeeping components. This is useful
when BYOK Table users need sources that the built-in HTTPS and trusted adapters
do not cover. See Airbyte's official [workload and job architecture](https://docs.airbyte.com/platform/understanding-airbyte/jobs).

The value is not in making Airbyte part of BYOK Table authority. The value is in
using Airbyte as an external bulk-movement system that writes through the BYOK
Grid ingestion contract.

### License and product boundary

The Airbyte platform repository uses [Elastic License 2.0](https://github.com/airbytehq/airbyte/blob/master/LICENSE).
The license permits use, copying, distribution, and modification, but it
prohibits providing a substantial set of the software features as a hosted or
managed service. Airbyte's own [license FAQ](https://github.com/airbytehq/airbyte/blob/master/docs/community/licenses/license-faq.md)
states that a product must not sell direct access to the Airbyte UI or API as an
ELT or ETL service.

Therefore, BYOK Table must describe the Airbyte platform as an ELv2-licensed
external dependency, not as part of the permissively licensed connector
boundary. A hosted BYOK Table product must get legal review before it
bundles, operates, exposes, or resells Airbyte. A user-owned external deployment
has a smaller legal and operational boundary.

The separate [Airbyte Protocol repository](https://github.com/airbytehq/airbyte-protocol)
uses the [MIT license](https://github.com/airbytehq/airbyte-protocol/blob/main/LICENSE).
This supports the current language-neutral destination design. It does not
require the BYOK Table destination to depend on the Airbyte platform code or CDK.

### Deployment and resource burden

Airbyte Core is a Kubernetes application. The official deployment guide
recommends the Airbyte Helm chart for a Kubernetes cluster. Local `abctl`
creates a Kubernetes cluster inside Docker. Airbyte recommends 4 or more CPUs
and at least 8 GB RAM for normal local performance. Low-resource mode still
uses 2 CPUs and 8 GB RAM. See the official [Core quickstart](https://docs.airbyte.com/platform/using-airbyte/getting-started/oss-quickstart),
[deployment guide](https://docs.airbyte.com/platform/deploying-airbyte), and
[`abctl` guide](https://docs.airbyte.com/platform/deploying-airbyte/abctl).

Production operation is more than one container. Airbyte Core owns its control
plane, scheduling, API, database, and Temporal components. Connector operations
start short-lived workload pods. Airbyte's scaling guide says to size the
cluster for concurrent sync pods plus check and discovery pods. It also says to
start with 4-core or 8-core nodes and at least 30 GB disk per node. See the
official [scaling guide](https://github.com/airbytehq/airbyte/blob/master/docs/platform/operator-guides/scaling-airbyte.md).

This burden conflicts with the BYOK Table goal of a small default installation.
It is acceptable only when a user explicitly chooses Airbyte for its connector
catalog.

### API and connector seams

The supported self-managed API is under
`<AIRBYTE_URL>/api/public/v1/`. The older Configuration API is deprecated and
unsupported. Airbyte can change that internal API without warning. See the
official [API documentation](https://docs.airbyte.com/developers/api-documentation).

A future BYOK Table control-plane bridge must use only the supported public API.
It must store an encrypted Airbyte API credential and opaque Airbyte resource
IDs. It must not read the Airbyte database or depend on internal APIs.

Airbyte connector specifications use JSON Schema. Secret fields can use the
`airbyte_secret` annotation for UI and API obfuscation. This annotation is not a
replacement for a secure secret store. See the official
[connector specification reference](https://github.com/airbytehq/airbyte/blob/master/docs/platform/connector-development/connector-specification-reference.md).

### Secrets, PII, and evidence

Airbyte must receive source credentials. It can also receive the BYOK Table
endpoint token for the destination. Airbyte Core can use external secret
managers, but its official secret-manager guide states that the default database
storage path stores connector secrets in plaintext. It also warns that changing
the secret-store configuration after connectors exist can break them. See the
official [secret management guide](https://github.com/airbytehq/airbyte/blob/master/docs/platform/deploying-airbyte/integrations/secrets.md).

A BYOK Table integration must assume that source records and possible PII pass
through Airbyte connector and orchestration pods. The operator must define log
redaction, object-storage retention, database backup, and connector evidence.
BYOK Table cannot claim that workspace deletion erases Airbyte state, logs,
backups, or source-side copies.

The current destination minimizes the BYOK Table secret scope. It needs only a
table endpoint URL and token. It does not need the SQLite/libSQL URL, workspace
master key, or provider credentials.

### Upgrades, support, and architecture support

Airbyte upgrades require downtime. Platform and connector versions have
separate update behavior. The official upgrade guide requires operators to
review release notes and chart changes. It also documents a MinIO image
migration that can block older installs. See the official
[upgrade guide](https://docs.airbyte.com/platform/operator-guides/upgrading-airbyte).

Connector support is not uniform. Airbyte maintains some connectors.
Marketplace connectors have no Airbyte support or service-level agreement.
Custom connectors remain the operator's responsibility. See the official
[connector support levels](https://github.com/airbytehq/airbyte/blob/master/docs/integrations/connector-support-levels.md).

`abctl` publishes `amd64` and `arm64` binaries. Connector image architecture
must still be checked per connector. Airbyte's Docker protocol guide requires
`amd64` support for platform use and recommends one multi-architecture image
for `amd64` and `arm64`. See the official
[Docker connector guide](https://github.com/airbytehq/airbyte/blob/master/docs/platform/understanding-airbyte/airbyte-protocol-docker.md)
and [`abctl` releases](https://github.com/airbytehq/abctl/releases).

### Airbyte decision

Do not add Airbyte platform services to the default Compose file or the BYOK
Grid Helm chart. Do not make Airbyte availability part of web or worker
readiness.

Keep the current destination now. Consider a future external-service bridge
only when all of these conditions are true:

- users request managed connection setup or sync status inside BYOK Table;
- the supported public API covers the required operations;
- the bridge does not expose Airbyte UI or API as a BYOK Table managed service
  without legal approval;
- credentials remain encrypted in SQLite/libSQL and are decrypted only for the
  outbound API call;
- connection creation and sync triggering are asynchronous and cannot block a
  core write;
- deletion documentation states that Airbyte copies are operator-managed; and
- every supported connector image is verified for the target CPU architecture.

## ClickHouse evaluation

### User value

ClickHouse is useful when terminal execution and ingestion history become large
enough that analytical scans compete with the interactive SQLite workload. It
is not useful for current cell state, workflow state, authorization, credential
lookup, or ingestion acknowledgement.

The current projection supports aggregate throughput, outcome, error, and
volume analysis over terminal events. It does not serve current product state.

The design calls the table rebuildable, but the repository does not yet provide
a complete reset and replay command. The rebuild operation is not yet verified.

### License and APIs

ClickHouse uses the [Apache License 2.0](https://github.com/ClickHouse/ClickHouse/blob/master/LICENSE).
This permits an optional open-source deployment without the Airbyte platform's
managed-service restriction.

The official [HTTP interface](https://clickhouse.com/docs/interfaces/http)
supports SQL queries and inserts from any language. It supports HTTPS on port
8443 when configured. It also supports parameterized queries. The current
projector uses these features for schema creation, `JSONEachRow` inserts, and a
parameterized workspace delete.

### Topology and resource burden

A single ClickHouse server is sufficient for local evaluation and for a
rebuildable non-critical projection when the operator accepts downtime and data
rebuild time. A highly available production cluster adds replicas and usually
ClickHouse Keeper coordination. Shards are optional and depend on scale. The
official Docker image directs Kubernetes
users to the official ClickHouse Operator, which manages ClickHouse and Keeper
clusters. See the official [server image documentation](https://github.com/ClickHouse/ClickHouse/blob/master/docker/server/README.md)
and [operator repository](https://github.com/ClickHouse/clickhouse-operator).

Resource needs depend on data volume, retention, concurrency, and query shape.
The official sizing guide recommends fast attached SSD storage for performance.
It says that total memory should not be below 8 GB for low data volume. It also
recommends memory-to-CPU ratios of 4 GB per core for general-purpose workloads,
8 GB per core for data-warehouse workloads, and 2 GB per core for
compute-optimized workloads. See the official
[sizing and hardware guide](https://clickhouse.com/docs/guides/sizing-and-hardware-recommendations).

This is a material burden for a small BYOK Table install. It is acceptable only
as an opt-in system after SQLite analytics are not sufficient.

### Storage, backup, retention, and erasure

The official image persists data under `/var/lib/clickhouse`. Production users
must also plan log storage, disk capacity, part merges, and retention. See the
official [Docker image documentation](https://github.com/ClickHouse/ClickHouse/blob/master/docker/server/README.md).

ClickHouse supports `BACKUP` and `RESTORE` to configured disks and S3-compatible
storage. This is a separate backup lifecycle from the authoritative SQLite
backup. See the official
[backup and restore overview](https://github.com/ClickHouse/clickhouse-docs/blob/main/docs/operations_/backup_restore/00_overview.md).

The current workspace erasure uses a lightweight `DELETE`. ClickHouse excludes
marked rows from later queries, but physical byte removal occurs during later
merges. See the official
[mutation guide](https://github.com/ClickHouse/ClickHouse/blob/master/docs/get-started/quickstarts/mutations.mdx).
A backup that was made before deletion can retain those rows until the operator
deletes that backup under its retention policy. The official backup guide says
that operators must define and test their backup and restore strategy. BYOK Table
must include old backups in deletion and evidence procedures.

### Security and PII

ClickHouse supports users, roles, grants, row policies, settings profiles, and
quotas. The default user starts with broad rights. The official access-control
guide recommends that operators create named users and restrict or disable the
default user for production use. See the official
[access-control guide](https://clickhouse.com/docs/operations/access-rights).

Production traffic must use TLS. ClickHouse requires an HTTPS port and
certificate configuration for TLS. See the official
[TLS configuration guide](https://github.com/ClickHouse/clickhouse-docs/blob/main/docs/guides/sre/tls/configuring-tls.md).

ClickHouse row policies must not become the BYOK Table authorization boundary.
The official guide states that row policies do not hide all row-count metadata
and should be relied on only for read-only users. BYOK Table application-facing
queries must authenticate in the web application and inject the authorized
workspace ID.

The current projection avoids source records and cell values. Keep that rule.
Adding arbitrary outbox payloads, prompts, provider responses, webhook bodies,
or row snapshots would create a new PII and evidence store and would require a
new architecture decision.

The current projector identity creates and alters the schema, inserts rows, and
deletes workspace rows. Production operation should separate schema migration
from steady-state projection. The steady-state identity should have only the
required insert and delete rights. A dashboard identity should be read-only.

### Releases and multi-architecture support

ClickHouse publishes frequent releases. Official guidance recommends stable
releases by default. Stable releases are approximately monthly, and the three
latest stable releases receive diagnostics and bug-fix backports. LTS releases
are twice yearly and receive one year of support. Operators must use realistic
preproduction tests and review changelogs before upgrades. See the official
[production release policy](https://clickhouse.com/docs/faq/operations/production).

The official server image supports `amd64` and `arm64`. The `arm64` image needs
ARMv8.2-A plus the Load-Acquire RCpc instruction. It supports Graviton 2 or
newer, but it does not support devices such as Raspberry Pi 4. The current BYOK
Grid documentation must not claim universal ARM64 support. See the official
[server image compatibility section](https://github.com/ClickHouse/ClickHouse/blob/master/docker/server/README.md#compatibility).

### ClickHouse decision

Keep the current optional projector. Keep it disabled by default in Compose and
Helm. Do not add ClickHouse to the web or workflow-worker dependency graph.
Do not make projector readiness part of core readiness.

BYOK Table should continue to ship:

- the strict event contract;
- the projector image;
- an evaluation-only Compose profile;
- an optional Helm Deployment that points to an operator-owned HTTPS endpoint;
- independent retry, health, and erasure checkpoints; and
- documentation for least privilege, backup, retention, and rebuild.

BYOK Table should not ship a production ClickHouse cluster, Keeper cluster, or
ClickHouse Operator as a chart dependency.

## SQLite-only alternatives

Use these alternatives before adding another stateful system:

1. Use the built-in bounded HTTPS JSON source for scheduled imports. It supports
   explicit cursor pagination and durable SQLite checkpoints. See
   [ADR 0010](adr/0010-durable-scheduled-sources.md).
2. Use the provider-neutral push-ingestion API from scripts, ELT systems, or
   scheduled jobs. It supports table-scoped tokens, durable acceptance, exact
   idempotency, and asynchronous application. See the
   [push-ingestion guide](PUSH_INGESTION.md).
3. Use CSV import for operator-controlled bulk loads.
4. Query bounded recent aggregates from SQLite when event volume is modest.
   Add narrow indexes or maintained summary rows only after query evidence
   identifies a problem.
5. Export sanitized event data to an operator-selected analytical tool through
   the same allowlisted projection contract. Do not add a generic outbox dump.
6. Apply retention to terminal event history before adding ClickHouse. A smaller
   authoritative history can remove the need for another database.

Items 1 through 4 and item 6 avoid another data store. Item 5 adds an external
data copy with its own backup, deletion, and security duties. Use an external
system only when measurements show that the built-in options are not sufficient.

## Non-negotiable boundaries

Any future work must preserve these rules:

- SQLite/libSQL is the sole authority.
- No optional remote call occurs inside an authoritative product transaction.
- Optional-service availability does not control core-write or workspace-delete
  completion. Short SQLite writer contention remains possible.
- The web and workflow worker do not require Airbyte or ClickHouse credentials.
- Airbyte receives only table-scoped push tokens or a separately approved API
  credential.
- ClickHouse receives only strict, versioned, content-minimized event rows.
- No arbitrary outbox payload is forwarded.
- Cross-system erasure uses durable SQLite receipts and independent retries.
- Backup and restore evidence identifies every retained external copy.
- Every image is pinned by version and digest in controlled deployment
  examples.
- Upgrade tests use real supported versions before production rollout.
- A hosted product gets legal review before it operates or exposes Airbyte.

## Issue-sized next steps

### Now

1. **Record this decision in the architecture index.** Link this evaluation from
   ADR 0035, ADR 0023, ADR 0024, `SELF_HOSTING.md`, and the README. Mark stale
   PostgreSQL authority text in earlier ADRs as amended by ADR 0035.
2. **Make Airbyte retry idempotency stable across process restarts.** Derive the
   key from Airbyte-provided stable sync and checkpoint data, or persist the
   destination checkpoint before submission. Add a crash-before-`STATE` test.
3. **Add an Airbyte destination compatibility job.** Run `spec`, `check`, and a
   state-gated `write` test against one pinned supported Airbyte Core release.
   Keep the Airbyte platform outside the default test and release graph.
4. **Publish an Airbyte installation note.** Document how a user adds the BYOK
   Grid destination image to a user-owned Airbyte instance. Include token scope,
   upsert-only behavior, no delete propagation, and CPU-architecture checks.
5. **Add ClickHouse restore and rebuild evidence.** First add an explicit,
   guarded reset and replay procedure for retained allowlisted events. Then
   create an operator drill that recreates an empty derived table, replays the
   events, checks counts, and records duration. Do not include ClickHouse in the
   SQLite restore critical path.
6. **Add projection lag evidence.** Record oldest unprojected event age, retry
   count, and last sanitized error. Keep these metrics out of core readiness.
7. **Document ClickHouse production grants.** Provide the minimum schema-init,
   insert, select, and delete privileges for separate migration, projector, and
   dashboard users. Do not use the default user.

### Later, only after demand is measured

8. **Design an external Airbyte API bridge.** Limit the first issue to listing
   supported connections and triggering or observing a sync through the public
   API. Store only encrypted API credentials and opaque IDs. Do not embed the
   Airbyte UI.
9. **Add an Airbyte copy-erasure runbook.** Define operator steps for connection
   deletion, log and state retention, secret removal, backups, and evidence.
10. **Design an authenticated analytics query API.** Accept no caller-provided
    workspace authority. Resolve authorization in BYOK Table and parameterize the
    workspace ID in ClickHouse.
11. **Re-evaluate the event schema.** Add a field or event type only when a named
    product query needs it. Review PII, retention, erasure, cardinality, and
    rebuild effects in the same issue.

### Do not schedule without a new architecture decision

- Bundling Airbyte Core into the BYOK Table Compose or Helm default.
- Making Airbyte the source scheduler or ingestion authority.
- Making ClickHouse the grid, workflow, authorization, or batch-status store.
- Sending row contents, cell values, prompts, provider responses, or arbitrary
  outbox payloads to ClickHouse.
- Making optional-system health a prerequisite for core web or worker health.

## Final recommendation

Keep the SQLite/libSQL-only stack as the default and sole authority.

Keep the Airbyte destination now, but do not integrate or bundle the self-hosted
Airbyte platform. Reconsider a narrow external API bridge later when user demand,
public API coverage, legal review, deletion procedures, and connector
architecture support are all proved.

Keep the existing ClickHouse projector now as an opt-in derived analytics path.
Do not bundle a production ClickHouse topology. Continue to require strict data
minimization, independent failure handling, operator-owned backups and upgrades,
and a complete SQLite-only operating mode.
