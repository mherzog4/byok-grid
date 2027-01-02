# Template bundles

A template bundle is a versioned, provider-neutral document for tables, saved views, synthetic rows, and workflow drafts. The version 1 contract is `TemplateBundle` in `packages/domain/src/template-policy.ts`.

## Safety contract

A bundle has `schemaVersion: 1` and `kind: "byok-table.template" (legacy kind "byok-grid.template" is still accepted)`. All resource IDs and references are bundle-local UUIDs. An importer must allocate new workspace UUIDs and rewrite every table, column, row, view, workflow, node, edge, formula, filter, and mapping reference.

Connector columns refer to a connector requirement with `requirementId`. They never contain a workspace `credentialId`. Credentials are selected from the BYOK vault during import readiness review.

The schema is strict and rejects unknown fields. It also rejects secret-bearing fields, authenticated endpoint URLs, source cursors, provider output fields, run history, workspace IDs, unlisted webhook destinations, and React Flow or XState snapshots. A webhook node can reference only a disabled optional destination declared by the bundle, and import keeps it in the unpublished draft. A row section is accepted only when it has `dataClass: "synthetic"`.

The bundle contains portable workflow draft graphs. Import must leave each workflow as a draft. Import must not publish or run a workflow.

## BYOK GTM example

The committed example is in `examples/templates/byok-gtm/template.json`. It creates:

- `GTM Sample Companies` with four fictitious rows that use reserved `.example` domains;
- the `Run in template` saved view;
- `GTM Matched Companies`;
- `GTM Rejected Companies`;
- the `BYOK GTM company qualification` workflow draft.

The flow is:

```text
Table rows
  → Enrich company with Hunter
  → Qualify with OpenAI
  → Filter Qualification normalized = MATCH
      matched  → Write GTM Matched Companies
      rejected → Write GTM Rejected Companies
```

Both enrichment steps use `pending` mode. Hunter Domain Search has a literal result limit of `1`. OpenAI Generate Text has `max_output_tokens: 32`. The installed graph ends at internal tables. Outbound delivery is disabled by default.

`Qualification prompt` uses:

```text
CONCAT(
  "Qualify this company for a B2B software ICP.",
  "\nCompany: ", [Company],
  "\nDomain: ", [Domain],
  "\nProfile: ", [Company profile],
  "\nEnrichment: ", [Company enrichment],
  "\nReturn exactly MATCH or REJECT."
)
```

`Qualification normalized` uses:

```text
UPPER(TRIM([AI qualification]))
```

## Setup

```text
npm run db:migrate
npm run dev:workflows
```

Then:

1. Save a Hunter API key in the BYOK vault.
2. Save an OpenAI project key in the BYOK vault.
3. Open Workflows.
4. Select **BYOK GTM company qualification**.
5. Review readiness and bind the Hunter and OpenAI requirements to saved credentials.
6. Install the draft.
7. Review the tables, view, connector inputs, routes, and request boundary.
8. Publish the workflow when it is correct.

Do not put provider keys in `.env`, the bundle, workflow graphs, fixtures, or documentation.

## Import path

The Workflows template card uses the same authenticated API as other clients:

```text
POST /api/workspaces/:workspaceId/template-imports/preview
POST /api/workspaces/:workspaceId/template-imports
```

Preview accepts the selected Hunter and OpenAI credential IDs and makes no database changes. Apply requires the returned digest, installs all resources in one immediate transaction, and returns the draft workflow plus source, matched, and rejected table links. It never publishes or starts a run.

For code-level seeding or controlled exports, use `previewSqliteTemplateImport`, `applySqliteTemplateImport`, and `exportSqliteTemplateBundle` from `@byok-table/db`. Export requires explicit table and workflow IDs and omits all workspace rows because SQLite does not persist synthetic-row provenance.

## Simulate before publish

Use workflow simulation to inspect route behavior before publication. Confirm that the `MATCH` branch points to `GTM Matched Companies`, the rejected branch points to `GTM Rejected Companies`, and no outbound destination exists. Simulation does not replace provider readiness checks or a real run.

## Run

Run the published version. The trigger view initially selects four rows. One base run makes:

- four Hunter Domain Search requests;
- four OpenAI Responses API requests;
- 128 configured maximum output tokens across OpenAI requests.

The workflow runner permits two retries after the first step attempt. Hunter rate-limit and upstream failures are retryable, so the current worst case is 12 Hunter request attempts. OpenAI request failures are terminal under the current connector policy, so its current worst case remains four attempts. Input token usage depends on each enrichment payload. A provider can charge for an ambiguous request that fails before BYOK Table receives a clear result.

## Inspect

Inspect these surfaces after the run:

- `Company enrichment`, `AI qualification`, and formula cells in `GTM Sample Companies`;
- matched and rejected output rows;
- workflow run and step statuses;
- attempt counts and sanitized errors;
- connector attribution: connector ID, version, and action;
- cell-run evidence, result semantics, limitations, and provider usage;
- named matched and rejected route overlays and their linked row filters.

Evidence must stay redacted. It must not contain API keys, authorization headers, credential UUIDs, raw provider request URLs, or real workspace exports.

## Retry and rerun behavior

Retryable step failures retry automatically in the same workflow run. After a terminal configuration failure, fix the credential or provider setup and start a new run.

`pending` mode does not repeat enrichment cells that already succeeded. A new full workflow run can still write duplicate output rows because `destination.write_table` idempotency is scoped to one run. Clear or archive the two sample output tables before a manual full rerun.

## Cleanup

A disposable local database or a disposable workspace is the safest cleanup boundary. There is no individual workflow deletion interface.

For an existing workspace:

1. Wait for active work to stop.
2. Archive `GTM Sample Companies`, `GTM Matched Companies`, and `GTM Rejected Companies`.
3. Revoke template-only credentials when they are no longer needed.
4. Use workspace purge only when the complete workspace is disposable.

## Optional outbound webhook

The bundle declares a webhook as optional and `enabledByDefault: false`. It contains no endpoint URL, signing credential, or webhook node.

To add outbound delivery after you inspect the internal matched results:

1. Create a webhook signing credential.
2. Create a manual webhook destination.
3. Test the receiver.
4. Add `destination.send_webhook` to the matched route.
5. Review the payload and publish a new workflow version.

This explicit confirmation prevents a sample template from sending data outside the workspace by default.

## Provider attribution, evidence, and cost boundary

### Hunter

- Connector: `hunter` version `1.2.0`.
- Action: `domain_search`.
- Boundary: one Domain Search request per selected row, with `limit: 1`.
- Evidence: inspect the cell-run outcome, connector manifest identity, and the labeled request-attempt count. Hunter does not expose billable credit units in this response, so BYOK Table does not invent them.
- References: [Hunter API documentation](https://hunter.io/api-documentation/v2), [Hunter API credit guide](https://help.hunter.io/en/articles/1970956-hunter-api), and [Hunter pricing](https://hunter.io/pricing/).

Hunter credit rules depend on the account plan and can change. Check the current guide before a run.

### OpenAI

- Connector: `openai` version `1.1.0`.
- Action: `generate_text` through the Responses API.
- Boundary: one request per selected row, with `max_output_tokens: 32`.
- Evidence: inspect token usage, outcome, limitations, and connector manifest identity.
- Reference: [OpenAI API pricing](https://developers.openai.com/api/docs/pricing).

OpenAI billing uses the selected model's current input and output token rates. Do not use a fixed currency estimate from this template. Trusted pricing sources and hard workspace caps are separate policy concerns.
