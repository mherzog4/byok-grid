# Clay feature-parity inventory

This document supports [issue #81](https://github.com/mherzog4/byok-grid/issues/81)
and the [BYOK GTM roadmap](https://github.com/mherzog4/byok-grid/issues/85).
It records public product facts, current BYOK Table capabilities, gaps, and
unknowns. It is not a request to copy Clay code, assets, data, or private
behavior.

Inventory review date: 2026-12-02.

## Lawful authorized-use evidence protocol

This protocol takes its evidence discipline from REA, but BYOK Table does not
use REA as a product or runtime dependency. REA recommends stable evidence
references, source authority, limitations, coverage, and residual unknowns. It
also says that incomplete evidence does not prove absence. See the public
[REA evidence workflow](https://github.com/morluto/rea/blob/d45cb8016a16b1e2d04d0736d0f0885b98af8682/.agents/skills/reverse-engineer-anything/references/evidence-workflows.md)
(accessed 2026-12-02). REA limits its intended use to lawful research on
software that the researcher owns or is authorized to examine. It rejects
access-control bypass, proprietary-code copying, and license circumvention. See
the public [REA README](https://github.com/morluto/rea/blob/d45cb8016a16b1e2d04d0736d0f0885b98af8682/README.md) and
[responsible-use disclaimer](https://github.com/morluto/rea/blob/d45cb8016a16b1e2d04d0736d0f0885b98af8682/DISCLAIMER.md)
(accessed 2026-12-02).

Use this process for each parity claim:

1. **Set authority and scope.** Use public first-party documentation, public
   repositories, or an account and data that the researcher owns and is
   authorized to test. Record the allowed target, account, environment, data,
   actions, and retention period before any runtime observation.
2. **Use the least intrusive source.** Prefer public documentation. Use an owned
   test account only when documentation cannot answer the question. Do not
   bypass authentication, authorization, rate limits, bot controls, feature
   gates, license checks, or technical protection measures.
3. **Minimize collection.** Use synthetic data. Do not collect another user's
   data, secrets, session material, private API responses, proprietary code, or
   copied assets. Do not infer hidden contracts from unauthorised traffic.
4. **Record facts, not implementation guesses.** Describe visible inputs,
   outputs, limits, and failure behavior. Do not reproduce source-like output,
   private schemas, branding, or protected expression.
5. **Preserve limits and contradictions.** Record partial coverage, plan or
   date sensitivity, failed observations, and evidence that conflicts with the
   claim. A missing public statement is `unknown`, not proof that the feature
   does not exist.
6. **Stop when authority is unclear.** Do not continue until the owner or legal
   reviewer confirms the scope. Research tooling does not create permission.
7. **Review before implementation.** A maintainer must confirm that the proposed
   BYOK Table behavior is independently designed, uses existing modules or open
   standards where practical, and does not require copied code or assets.

### Evidence record

Each future observation must use one record with these fields:

| Field            | Required content                                                      |
| ---------------- | --------------------------------------------------------------------- |
| `evidence_id`    | Stable repository-local ID.                                           |
| `capability`     | One inventory area and the specific behavior under review.            |
| `claim`          | One testable statement.                                               |
| `authority`      | Public source, owned account, or written authorization and scope.     |
| `target`         | Product, public URL, plan if known, and observed version or date.     |
| `method`         | Documentation review or authorized observation steps.                 |
| `result`         | What was directly observed, without implementation guesses.           |
| `sources`        | Direct first-party links or retained authorized artifacts.            |
| `coverage`       | Inputs, cases, plans, and environments that were examined.            |
| `limitations`    | Missing cases, source age, plan restrictions, and measurement limits. |
| `contradictions` | Evidence that weakens or conflicts with the claim.                    |
| `confidence`     | `high`, `medium`, `low`, or `unknown`.                                |
| `unknowns`       | Questions that need new authoritative evidence.                       |
| `review`         | Researcher, reviewer, access date, and next review date.              |

Do not store credentials, personal data, private response bodies, or copied
assets in an evidence record.

### Confidence and unknown handling

- **High:** A current direct first-party source states the behavior, or a
  repeatable authorized observation confirms it with complete relevant
  coverage.
- **Medium:** The source is first-party but plan-sensitive, incomplete, or not
  confirmed in the target environment.
- **Low:** The statement is an inference from limited evidence. It must not be a
  parity requirement without more research.
- **Unknown:** No adequate authorized evidence exists. Keep the question open.
  Do not convert an unknown into a negative claim.

### Refresh process

Review this inventory every quarter and before work starts on a listed gap.
For each review:

1. Check each public link and record the new access date.
2. Compare the current page with the recorded claim. Keep a short change note
   when meaning, availability, or limits changed.
3. Recheck the current BYOK Table README, accepted ADRs, shipped UI, and tests.
   An ADR alone does not prove that the current release exposes a capability.
4. Lower confidence when a source disappears or becomes ambiguous. Move removed
   or unresolved behavior to `unknown`; do not silently preserve it as fact.
5. Add new evidence as a new record or revision. Keep the prior source and date
   so roadmap decisions remain auditable.
6. Close a gap only after repository evidence verifies the acceptance criteria.

## Initial inventory

The Clay column below contains only facts found in public first-party Clay
documentation. Each Clay source has an access date. The BYOK Table column uses
current repository implementation evidence, documentation, and merged pull
requests. BYOK Table repository evidence does not establish Clay behavior, and
Clay-source evidence does not prove that BYOK Table implements a capability.

| Area                    | Observed public Clay facts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Existing BYOK Table capability                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Gap                                                                                                                                                                                                                                                         | Confidence and unknowns                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tables                  | Clay tables accept sources such as list builders, CRM systems, webhooks, and CSV files. Public settings also describe table-level and column-level auto-run, conditional runs, duplicate-table support, and a graph view. Sources: [Sources](https://university.clay.com/docs/sources), [Table management settings](https://university.clay.com/docs/table-management-settings). Accessed 2026-12-02.                                                                                                                                                                                                  | Bounded multi-table workspaces, typed sparse cells, CSV import, saved typed views, schema archival and restoration, type conversion, keyset pagination, and virtualization are shipped. See [README](../README.md), [ADR 0015](adr/0015-multi-table-schema-authoring.md), [ADR 0016](adr/0016-typed-input-editing.md), and [ADR 0035](adr/0035-sqlite-first-application-core.md).                                                                                                                                                                                                                                                                                                               | No auto-dedupe policy or table-level dependency graph view is documented as shipped. Table sources exist, but setup is split across import, source, and push-ingestion surfaces.                                                                            | **High** for listed public and local facts. **Unknown:** Clay behavior for concurrent edits and complete table-history semantics was not tested.                                                                   |
| Enrichment providers    | Clay enrichments can use integrations, pre-built templates, reusable functions, Clay-provided accounts for some enrichments, or a user's connected account. Clay states that its marketplace connects to more than 150 data and AI providers. Sources: [Enrichments](https://university.clay.com/docs/enrichments), [Actions & Data Credits](https://university.clay.com/docs/actions-data-credits). Accessed 2026-12-02.                                                                                                                                                                              | BYOK Table exposes deterministic connector capability metadata, credential and host requirements, workspace readiness, worker and community-runner health, pinned column identities, connector run history, and redacted bounded run evidence. Hunter, OpenAI, generic HTTPS, and optional signed community connectors use the same contract. See merged [PR #95](https://github.com/mherzog4/byok-grid/pull/95), the [connector SDK](../packages/connector-sdk/src/index.ts), [readiness projection](../apps/web/src/lib/connector-readiness.ts), and [run-evidence repository](../packages/db/src/run-evidence.ts).                                                                           | The readiness and evidence contract gap from issue #83 is closed. The provider catalog remains small, and BYOK Table does not claim Clay marketplace breadth, provider-by-provider parity, a workspace usage dashboard, or hard provider-neutral budgets.   | **High** for the separate public Clay facts and linked BYOK Table implementation evidence. **Unknown:** No provider-by-provider Clay catalog was enumerated because catalog membership and plan access can change. |
| Waterfalls              | Clay waterfalls run multiple providers in a chosen sequence. Users can reorder, add, remove, or disable providers and save a waterfall configuration as a template. Source: [Waterfalls](https://university.clay.com/docs/building-a-data-waterfall). Accessed 2026-12-02.                                                                                                                                                                                                                                                                                                                             | BYOK Table ships an ordered two-provider HTTP waterfall with result paths, no-match checkpoints, idempotency, and resumable execution. See [README](../README.md), [ADR 0005](adr/0005-versioned-connector-protocol.md), and [ADR 0013](adr/0013-dependency-driven-automatic-enrichment.md).                                                                                                                                                                                                                                                                                                                                                                                                    | The authoring UI is fixed to two HTTP providers. It does not compose an arbitrary ordered set of installed connector actions or save a reusable waterfall template.                                                                                         | **High.** **Unknown:** Public Clay docs do not establish every stop, error, and retry rule.                                                                                                                        |
| Formulas                | Clay formulas use JavaScript expressions and document standard JavaScript objects, Lodash, Moment.js, and FormulaJS functions. Clay can generate formulas from plain-language instructions and preview referenced columns. Source: [Formulas](https://university.clay.com/docs/formula-generator). Accessed 2026-12-02.                                                                                                                                                                                                                                                                                | BYOK Table uses a bounded, deterministic formula language with typed ASTs, stable column IDs, dependency graphs, cycle checks, and atomic recomputation. It intentionally does not execute user JavaScript. See [ADR 0017](adr/0017-safe-formula-language.md).                                                                                                                                                                                                                                                                                                                                                                                                                                  | Function coverage and authoring assistance are narrower. Arbitrary JavaScript parity is not recommended because it would weaken the current safety boundary.                                                                                                | **High.** **Unknown:** Exact Clay sandbox and resource limits are not stated in the reviewed public page.                                                                                                          |
| AI steps                | Clay's public `Use AI` docs describe web research, classification, content creation or modification, image generation, model selection, typed output fields or JSON Schema, and optional user API keys. Source: [Use AI](https://university.clay.com/docs/use-ai-integration-overview). Accessed 2026-12-02.                                                                                                                                                                                                                                                                                           | BYOK Table ships a BYOK OpenAI Responses action with frozen prompts and settings, fixed-host egress, `store: false`, token provenance, and text projection. AI connector nodes can run in portable visual workflows. See [ADR 0008](adr/0008-byok-ai-enrichment.md), [ADR 0005](adr/0005-versioned-connector-protocol.md), and [ADR 0036](adr/0036-portable-visual-workflow-execution.md).                                                                                                                                                                                                                                                                                                      | One provider and one visible text projection are available. Provider-neutral structured AI outputs, classification, and a bounded web-research action are missing.                                                                                          | **High** for documented surfaces. **Unknown:** Model availability, pricing, and provider selection can change and must be refreshed before implementation.                                                         |
| Branching               | Clay conditional runs evaluate a true or false condition to run or skip an action. Public conditional-statement docs also describe `IF`, `ELSE IF`, and `ELSE` logic in formulas and other workflow fields. Sources: [Conditional runs](https://university.clay.com/docs/conditional-runs), [Conditional statements](https://university.clay.com/docs/conditional-statements). Accessed 2026-12-02.                                                                                                                                                                                                    | BYOK Table has portable visual workflows with named `matched` and `rejected` routes, deterministic plans, durable step state, side-effect-free local simulation with bounded synthetic outputs, named route diagnostics, and durable run overlays projected from existing run and step ledgers. See merged [PR #97](https://github.com/mherzog4/byok-grid/pull/97), [workflow simulation](../packages/domain/src/workflow-simulation.ts), [editor overlay projection](../apps/web/src/app/app/workflow-editor-model.ts), and [workflow run storage](../packages/db/src/sqlite/workflow-runs.ts).                                                                                                | The simulation and run-overlay gap from issue #80 is closed. Join, loop, and approval semantics remain intentionally undefined, and BYOK Table does not claim a general Clay visual branch-and-join model.                                                  | **High** for the separate public Clay facts and linked BYOK Table implementation evidence. **Unknown:** The reviewed Clay pages do not prove a general visual branch-and-join execution model.                     |
| Scheduling              | Clay documents recurring source refresh and recurring re-runs for selected enrichment or action columns. The listed frequencies are hourly, daily, weekly, and monthly, with some plan restrictions. Sources: [Scheduled sources](https://university.clay.com/docs/scheduled-sources), [Scheduled columns](https://university.clay.com/docs/scheduled-columns). Accessed 2026-12-02.                                                                                                                                                                                                                   | BYOK Table ships durable scheduled HTTPS JSON and incremental HubSpot sources with missed-interval coalescing, pause and resume, stable identities, and restart checkpoints. Automatic enrichment can run when dependencies change. See [ADR 0010](adr/0010-durable-scheduled-sources.md), [ADR 0013](adr/0013-dependency-driven-automatic-enrichment.md), and [ADR 0028](adr/0028-incremental-hubspot-contact-source.md).                                                                                                                                                                                                                                                                      | There is no documented user-facing schedule that periodically re-runs selected enrichment columns independent of source changes.                                                                                                                            | **High.** **Unknown:** Time-zone, backfill, and overlap behavior for Clay scheduled columns was not established by the reviewed pages.                                                                             |
| Webhooks                | Clay documents an inbound table source that accepts JSON over HTTP POST. It supports an optional authentication header and an optional idempotency key that updates the latest payload instead of adding a duplicate row. Source: [Webhooks in Clay](https://university.clay.com/docs/webhook-integration-guide). Accessed 2026-12-02.                                                                                                                                                                                                                                                                 | BYOK Table ships durable signed outbound row webhooks and token-scoped inbound push ingestion with exact-request idempotency, bounded bodies, revocation, staging, and stable-key upserts. See [ADR 0011](adr/0011-signed-webhook-deliveries.md), [ADR 0012](adr/0012-row-settlement-automations.md), and [ADR 0023](adr/0023-token-scoped-push-ingestion.md).                                                                                                                                                                                                                                                                                                                                  | The secure primitives exist, but there is no simple table-bound “monitor webhook” setup that maps one event payload to a row without an ELT-oriented setup flow.                                                                                            | **High.** **Unknown:** Public evidence reviewed here covers Clay inbound webhooks, not a general signed outbound webhook contract.                                                                                 |
| CRM sync                | Clay's HubSpot integration documents object import plus create, lookup, update, association, list, and sequence actions. Its Salesforce integration documents imports plus lookup, create, update, upsert, and lead conversion actions. Sources: [HubSpot integration](https://university.clay.com/docs/hubspot-integration-overview), [Salesforce integration](https://university.clay.com/docs/salesforce-integration-overview). Accessed 2026-12-02.                                                                                                                                                | BYOK Table has an incremental HubSpot contact source and durable conditional HubSpot contact updates with fixed-host BYOK execution and retry audit. See [ADR 0014](adr/0014-durable-hubspot-writebacks.md) and [ADR 0028](adr/0028-incremental-hubspot-contact-source.md).                                                                                                                                                                                                                                                                                                                                                                                                                     | HubSpot coverage is limited to contact reads and updates. Salesforce and broader CRM object, association, lookup, create, and upsert actions are missing.                                                                                                   | **High.** **Unknown:** Full Clay field coverage and plan-specific CRM limits were not inventoried.                                                                                                                 |
| Usage and cost controls | Clay separates platform Actions from Data Credits, exposes usage breakdowns, estimates some run costs, and documents resource or shared credit limits that stop credit-consuming execution at the limit. Sources: [Actions & Data Credits](https://university.clay.com/docs/actions-data-credits), [Credit usage](https://university.clay.com/docs/credit-usage), [Credit budgets](https://university.clay.com/docs/credit-budgets). Accessed 2026-12-02.                                                                                                                                              | BYOK Table previews bulk row, request, and maximum-token exposure; enforces deployment ceilings; records actual OpenAI token usage; and exposes durable run progress and cancellation. It does not claim currency estimates without a trusted pricing source. See [ADR 0009](adr/0009-cost-aware-bulk-runs.md) and [ADR 0008](adr/0008-byok-ai-enrichment.md).                                                                                                                                                                                                                                                                                                                                  | There is no workspace-facing usage dashboard, provider-neutral usage ledger, or assignable hard budget. Current limits are mainly deployment and run scoped.                                                                                                | **High** for the capability categories. **Unknown:** Clay pricing amounts and plan thresholds are intentionally not treated as stable parity requirements.                                                         |
| Templates               | Clay documents ready-to-use templates, reusable functions, saved waterfall templates, and table or workbook template links. Shared table or workbook templates include structure and one sample row, not the full table data. Sources: [Templates and Claybooks](https://university.clay.com/docs/templates-and-claybooks-overview), [Share workbooks and tables as templates](https://university.clay.com/docs/workbook-table-sharing-guide), [Waterfalls](https://university.clay.com/docs/building-a-data-waterfall), [Functions](https://university.clay.com/docs/functions). Accessed 2026-12-02. | BYOK Table ships a strict provider-neutral template-bundle format for table schemas, saved views, formulas, synthetic rows, workflow drafts, connector requirements, credential preflight, digest-bound atomic import, and controlled export. The built-in BYOK GTM template uses Hunter and OpenAI without embedding credentials and installs as an unpublished internal-output draft. See merged [PR #98](https://github.com/mherzog4/byok-grid/pull/98), the [template contract](TEMPLATES.md), [template policy](../packages/domain/src/template-policy.ts), [SQLite template repository](../packages/db/src/sqlite/templates.ts), and [example](../examples/templates/byok-gtm/README.md). | The first end-to-end slice from issue #84 is closed. BYOK Table does not yet provide a Clay-scale template catalog, hosted discovery or sharing, reusable-function parity, saved arbitrary waterfall templates, or documented marketplace update semantics. | **High** for the separate public Clay facts and linked BYOK Table implementation evidence. **Unknown:** Public-template moderation, discovery, and update semantics were not researched.                           |
| Collaboration           | Clay documents Admin, Editor, and Viewer roles, invitations, restricted workbook edit access with invited collaborators, and Enterprise user groups for shared access to resources. Sources: [Roles and permissions](https://university.clay.com/docs/roles-and-permissions), [User groups](https://university.clay.com/docs/user-groups). Accessed 2026-12-02.                                                                                                                                                                                                                                        | The current release is a fork-first single-user local workspace with no signup, sign-in, sessions, or email delivery. [ADR 0006](adr/0006-workspace-collaboration.md) records an accepted owner, administrator, member, and hashed-invitation design, but [ADR 0035](adr/0035-sqlite-first-application-core.md) and the current [README](../README.md) define the shipped SQLite-first local profile.                                                                                                                                                                                                                                                                                           | Multi-user authentication, invitations, active role enforcement, resource-specific collaboration, and group access are not shipped in the current profile.                                                                                                  | **High** for the current README and public role docs. **Unknown:** Real-time co-editing, conflict presentation, comments, and presence were not established from the reviewed Clay sources.                        |

## Recommended issue-sized gaps

The open items below remain independent roadmap candidates. Completed
implementation slices are retained for traceability and do not establish full
Clay parity. Each new issue must repeat the lawful research boundary and must
not require a REA runtime dependency.

### 1. Connector capability, readiness, and evidence contract — completed

Status: closed [issue #83](https://github.com/mherzog4/byok-grid/issues/83),
implemented by merged [PR #95](https://github.com/mherzog4/byok-grid/pull/95).
The implementation deepens the connector protocol from
[ADR 0005](adr/0005-versioned-connector-protocol.md) through the
[connector SDK](../packages/connector-sdk/src/index.ts),
[readiness projection](../apps/web/src/lib/connector-readiness.ts), and
[run-evidence repository](../packages/db/src/run-evidence.ts). This closes the
BYOK Table contract slice, not the provider-catalog breadth gap with Clay.

Verified slice criteria:

- The catalog shows each installed action's required inputs, credential type,
  fixed hosts, output type, version, and artifact provenance where applicable.
- A user can tell whether an action is ready before creating or running a
  column.
- Runs retain the connector identity and bounded evidence needed to explain the
  result or failure.
- Built-in and community connectors use the existing executors and trust rules.

### 2. General ordered connector waterfalls

Tracking: proposed follow-up under
[roadmap issue #85](https://github.com/mherzog4/byok-grid/issues/85).
Completed [issue #83](https://github.com/mherzog4/byok-grid/issues/83) now
supplies the connector evidence contract; arbitrary ordered waterfalls remain a
separate open slice.

Acceptance criteria:

- A waterfall can contain an ordered set of installed connector actions, not
  only two generic HTTP providers.
- Each step has an explicit typed success or no-match rule.
- Retry resumes after completed no-match steps and does not repeat them.
- Preview shows the maximum provider-call exposure.
- The implementation reuses connector manifests, cell runs, and current
  waterfall checkpoints.

### 3. Safe formula authoring assistant

Tracking: proposed follow-up under
[roadmap issue #85](https://github.com/mherzog4/byok-grid/issues/85).

Acceptance criteria:

- A user can request a formula in plain language and review the generated
  source before saving it.
- The result must parse into the existing bounded formula AST and pass current
  type, dependency, depth, and cycle checks.
- Sample-row previews show values and errors without triggering paid
  enrichments.
- No JavaScript, `eval`, or new formula runtime is added.

### 4. Scheduled enrichment-column refresh

Tracking: proposed follow-up under
[roadmap issue #85](https://github.com/mherzog4/byok-grid/issues/85).

Acceptance criteria:

- A user can select enrichment columns and a recurring schedule, then pause or
  resume it.
- Each occurrence creates a durable, inspectable run through the existing
  schedule, bulk-run, outbox, and cell-run modules.
- Missed occurrences coalesce, and overlapping runs do not duplicate active
  cells.
- Existing row, request, token, and automatic fan-out ceilings still apply.

### 5. Table-bound inbound webhook source

Tracking: proposed follow-up under
[roadmap issue #85](https://github.com/mherzog4/byok-grid/issues/85).

Acceptance criteria:

- A table can create and revoke an inbound endpoint without an external ELT
  tool.
- The endpoint uses the existing bounded request, token, staging, idempotency,
  stable-key, and row-application modules.
- The setup previews field mapping and rejects secret-bearing URL patterns.
- Repeated event IDs have documented, tested semantics.

### 6. CRM expansion as separate provider slices

Tracking: under
[roadmap issue #85](https://github.com/mherzog4/byok-grid/issues/85), propose one
issue for broader HubSpot objects and a separate issue for Salesforce. Do not
create one generic CRM abstraction before both slices prove a shared need.

Acceptance criteria for each issue:

- Start with one read path and one idempotent or convergent write path.
- Use a fixed provider host, BYOK credential, typed mappings, bounded responses,
  durable commands, and retry audit.
- Preserve external record identity and prevent silent blank-value overwrites.
- Reuse the source and writeback ledgers from ADRs 0010, 0014, and 0028.

### 7. Provider-neutral usage ledger and hard caps

Tracking: proposed follow-up under
[roadmap issue #85](https://github.com/mherzog4/byok-grid/issues/85).
Completed [issue #83](https://github.com/mherzog4/byok-grid/issues/83) now
supplies bounded provider usage evidence; workspace aggregation and hard caps
remain open.

Acceptance criteria:

- Completed attempts record provider requests and provider-reported usage when
  the connector returns it.
- A workspace can inspect usage by time, table, column, connector, and run.
- A hard cap blocks new paid work before queueing and gives a clear reason.
- Ambiguous retries remain visible as possible duplicate cost.
- Currency estimates remain absent until an operator selects a trustworthy,
  versioned pricing source.

### 8. Portable template bundle — completed first slice

Status: closed [issue #84](https://github.com/mherzog4/byok-grid/issues/84),
implemented by merged [PR #98](https://github.com/mherzog4/byok-grid/pull/98).
Repository evidence includes the [template contract](TEMPLATES.md),
[domain policy](../packages/domain/src/template-policy.ts),
[SQLite import/export module](../packages/db/src/sqlite/templates.ts), and
[BYOK GTM example](../examples/templates/byok-gtm/README.md). This completes the
first safe bundle and built-in template, not Clay catalog or marketplace parity.

Verified slice criteria:

- Export and import use a documented, versioned format for table schema,
  formulas, workflow graphs, connector requirements, and optional synthetic
  sample rows.
- Credentials, secret values, run history, and real workspace data are never
  included.
- Import validates connector availability and shows unresolved requirements
  before it changes the workspace.
- The format reuses portable workflow graphs and connector manifests; it does
  not depend on React Flow or a hosted marketplace.

### 9. Collaboration baseline

Tracking: proposed follow-up under
[roadmap issue #85](https://github.com/mherzog4/byok-grid/issues/85).

Acceptance criteria:

- The shipped profile can opt into authenticated multi-user workspaces without
  changing SQLite as the application authority.
- Owner, administrator, and member permissions follow one shared policy and are
  enforced in every repository path.
- Invitation tokens are one-time, hashed at rest, expiring, and safe to revoke.
- Cross-workspace authorization tests cover tables, credentials, workflows, and
  runs.
- Real-time presence, comments, and group policy remain separate issues.

### 10. Branch simulation and run overlays — completed

Status: closed [issue #80](https://github.com/mherzog4/byok-grid/issues/80),
implemented by merged [PR #97](https://github.com/mherzog4/byok-grid/pull/97).
Repository evidence includes
[workflow simulation](../packages/domain/src/workflow-simulation.ts),
[editor overlay projection](../apps/web/src/app/app/workflow-editor-model.ts),
and [workflow run storage](../packages/db/src/sqlite/workflow-runs.ts). This
closes simulation and overlay work without adding join, loop, or approval
semantics or claiming a broader Clay workflow model.

Verified slice criteria:

- A draft can be simulated with synthetic rows without provider calls.
- The editor shows which named routes activate and why other routes skip.
- A durable run overlay reads existing workflow and step ledgers rather than a
  second state store.
- Join, loop, and approval nodes remain out of scope until their domain
  semantics have separate decisions.

## Local architecture references

The inventory depends especially on these accepted decisions:

- [ADR 0005: Versioned connector protocol](adr/0005-versioned-connector-protocol.md)
- [ADR 0006: Workspace collaboration](adr/0006-workspace-collaboration.md)
- [ADR 0008: BYOK AI enrichment](adr/0008-byok-ai-enrichment.md)
- [ADR 0009: Cost-aware bulk runs](adr/0009-cost-aware-bulk-runs.md)
- [ADR 0010: Durable scheduled sources](adr/0010-durable-scheduled-sources.md)
- [ADR 0011: Signed webhook deliveries](adr/0011-signed-webhook-deliveries.md)
- [ADR 0012: Row-settlement automations](adr/0012-row-settlement-automations.md)
- [ADR 0013: Automatic enrichment](adr/0013-dependency-driven-automatic-enrichment.md)
- [ADR 0014: HubSpot writebacks](adr/0014-durable-hubspot-writebacks.md)
- [ADR 0015: Multi-table schema authoring](adr/0015-multi-table-schema-authoring.md)
- [ADR 0016: Typed input editing](adr/0016-typed-input-editing.md)
- [ADR 0017: Safe formula language](adr/0017-safe-formula-language.md)
- [ADR 0022: Community connector isolation](adr/0022-capability-constrained-community-connectors.md)
- [ADR 0028: Incremental HubSpot source](adr/0028-incremental-hubspot-contact-source.md)
- [ADR 0031: Connector transparency and revocation](adr/0031-workspace-connector-transparency-and-revocation.md)
- [ADR 0035: SQLite-first application core](adr/0035-sqlite-first-application-core.md)
- [ADR 0036: Portable visual workflow execution](adr/0036-portable-visual-workflow-execution.md)

## Explicit non-goals

- Exact visual or brand parity with Clay.
- Copying proprietary code, prompts, schemas, text, or assets.
- Research through unauthorised accounts, private endpoints, bypasses, or
  interception outside written scope.
- Treating a changing provider count, price, or plan limit as a stable product
  requirement.
- Adding arbitrary JavaScript execution to match formula syntax.
- Adding REA or another research tool to the BYOK Table runtime.
