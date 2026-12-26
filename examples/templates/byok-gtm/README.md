# BYOK GTM company qualification

This example is a provider-neutral `TemplateBundle` for four synthetic companies. It uses Hunter Domain Search and OpenAI Generate Text, then writes matched and rejected rows to internal tables.

## Included flow

```text
Table rows
  → Enrich company with Hunter
  → Qualify with OpenAI
  → Filter Qualification normalized = MATCH
      matched  → Write GTM Matched Companies
      rejected → Write GTM Rejected Companies
```

The source view selects four rows with reserved `.example` domains. Hunter uses `limit: 1`. OpenAI uses `max_output_tokens: 32`. Both enrichment workflow nodes use `pending` mode.

The fixture contains no provider key, credential ID, workspace ID, endpoint URL, run history, source cursor, real provider output, webhook node, React Flow state, or XState snapshot.

## Setup and run

```text
npm run db:migrate
npm run dev:workflows
```

1. Save Hunter and OpenAI keys through the BYOK vault.
2. Select **BYOK GTM company qualification** in Workflows.
3. Review connector readiness and bind both credentials.
4. Install and inspect the draft.
5. Simulate the matched and rejected routes.
6. Publish, then run the published version.

A base four-row run makes four Hunter requests and four OpenAI requests. With the current two workflow retries, Hunter can make 12 request attempts. OpenAI request failures are terminal under the current connector policy, so its worst case remains four attempts. The OpenAI configuration permits at most 128 output tokens across those four requests.

Inspect source connector cells, output tables, route overlays, step attempts, sanitized errors, provider attribution, redacted cell-run evidence, and token usage.

Retryable step failures retry in the same run. After a terminal setup failure, fix the provider or credential and start a new run. Before a manual full rerun, clear or archive the sample output tables because writes can duplicate across separate runs.

For cleanup, stop active work, archive all three tables, and revoke template-only credentials. Use workspace purge only for a disposable workspace.

Outbound delivery is disabled by default. To add it, create and test a signed webhook destination, add `destination.send_webhook` to the matched route, review the payload, and publish a new workflow version.

See [the template guide](../../../docs/TEMPLATES.md) for the contract, safety rules, evidence guidance, and provider cost links.
