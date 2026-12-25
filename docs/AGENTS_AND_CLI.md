# Agents, CLI, and spend controls

byok-grid gives agents the same guarded path that the UI uses. The MCP server
and the CLI are thin clients of the HTTP API (`apps/mcp`). They hold no policy
of their own. The API enforces every rule below.

## Safety model

- An agent spends money only through `preview_bulk_run` → `start_bulk_run`.
  The start call must quote the `selectionDigest` and row count of the
  preview. If the selected rows changed, the API answers `409` and nothing
  runs.
- Deployment ceilings (`BULK_RUN_MAX_*`) and workspace budgets apply to every
  run.
- No tool deletes data, archives schema, or edits budgets.
- Cell writes and restores carry the cell version. A stale agent cannot
  overwrite a newer edit.

## MCP server

Start the app (`npm run dev:workflows`), then add the server to your MCP client:

```json
{
  "mcpServers": {
    "byok-grid": {
      "command": "npx",
      "args": ["tsx", "apps/mcp/src/server.ts"],
      "env": { "BYOK_GRID_URL": "http://localhost:3000" }
    }
  }
}
```

Tools: `list_workspaces`, `list_tables`, `read_table`, `add_row`,
`write_cell`, `run_cell`, `preview_bulk_run`, `start_bulk_run`,
`bulk_run_status`, `cancel_bulk_run`, `cell_history`, `restore_cell`,
`evaluate_columns`, `waterfall_insights`, `get_spend`.

## CLI

```sh
npm run cli --workspace=@byok-grid/mcp -- workspaces
npm run cli --workspace=@byok-grid/mcp -- run --workspace <id> --table <id> --column <id> --limit 5
```

`run` prints the preview and asks before it starts. It starts only the rows
that the preview showed.

## Cell history and revert

Each enrichment cell has a **History** drawer. It shows every run with the
connector version, artifact digest, tokens, latency, and errors. It also shows
a diff against the previous value. **Restore this value** puts the value of an
earlier successful run back. The server derives that value from the stored
run output, with the same mapping as the worker. JSON fields can become their
own formula columns (`GET(column, "a.b.0")`).

## Evaluations on known answers

1. Add an input column, for example `Expected segment`, and fill it for a few
   rows.
2. Run each candidate AI column on those rows, for example with
   **Try 5 rows** or with a saved view.
3. Open **Quality and spend → Score columns**. It shows the accuracy, tokens,
   and latency of each candidate. Matching ignores case and extra whitespace.

## Adaptive waterfalls

A waterfall column takes 2–10 providers. After 20 attempts per provider,
**Quality and spend** suggests the order with the most hits per request. For a
"stop at the first match" search, this order needs the fewest paid requests.
A provider with fewer than 20 attempts keeps its position.

## Budgets

**Quality and spend → Budgets** sets daily or monthly request and token limits
for each provider. The workflow worker checks the budget before each provider
call. A run over the limit fails with a non-retryable `policy` error. Periods
start at 00:00 UTC. Budgets apply in the SQLite runtime (`apps/workflow-worker`).

- Each retry counts as one more request.
- A waterfall run counts under `http_waterfall`. An `http` budget also stops
  waterfall runs when it is used up, but waterfall requests do not add to the
  `http` count.
- A revoked AI connector cannot answer **Ask this table** questions, also when
  the question was queued before the revocation.

## AI providers

Built in: OpenAI, Anthropic, OpenRouter, and an optional local model.
Set `BYOK_GRID_LOCAL_MODEL_URL` (for example `http://127.0.0.1:11434/v1`) to
enable the local model. Only that origin is reachable, and only for that
connector. The other connectors keep the private-network block. Restart the
web app and the worker after you change the variable.

## First enrichment in one minute

```sh
npm install
npm run quickstart
```

The script makes `.env` with a new master key, migrates the database, starts
the app and the worker, and adds 5 sample rows with a **Demo data** column.
The demo connector returns fake company data. It needs no key and makes no
network call. Add a real provider key later in **Connections**.

## Edit a column and "only run if"

Use the ✎ button in a column header, or **Columns → Edit column**.

- Rename any column.
- Change the literal inputs of a provider action, such as the prompt or model.
- Set **Only run if** for any enrichment column (provider action, HTTPS lookup,
  or waterfall): `is not empty`, `is empty`,
  `equals`, `does not equal`, or `contains` (case is ignored). A row that does
  not match is skipped before any provider call. Bulk runs report it as
  skipped. Automatic runs ignore it without failing.

The **Column catalog** at the top of the columns panel lists every installed
provider action and says whether it needs a key.

## Import an API from OpenAPI

**Columns → Connect an HTTPS lookup → Import from an OpenAPI spec** reads an
OpenAPI 3 JSON document. It lists GET operations with an https server, no path
parameters, and a query parameter, and fills in the form. Authentication
stays with the stored HTTP credential.

## HubSpot writeback dry run

Before a row goes to HubSpot, the grid builds the exact payload and compares it
with the last successful delivery for that row. It shows the changed
properties and asks for confirmation. When nothing changed, nothing is sent.
`GET …/writebacks/{destinationId}/preview?rowId=` gives the same dry run to
scripts and agents.

## Ask this table

**Ask this table** is a chat panel. You choose an AI key, then ask a question
about the current table.

- The web app only stores the question. The workflow worker decrypts the key,
  sends the first 200 rows (at most 60,000 characters) and the question to the
  provider, and saves the answer.
- Questions count toward the provider budget (requests and tokens).
- The assistant reads data only. It cannot change cells or start runs. To let
  an agent act, use the MCP server, which keeps the preview and digest checks.

## Connector catalog and community connectors

The column catalog shows the origin of each connector: built in, or community
with its version, publisher keys, and artifact digest. Community connectors
come only from the signed registry that the operator sets in
`BYOK_GRID_CONNECTOR_REGISTRY_PATH`, and they appear after a workspace admin
installs them from the marketplace.

## Marketplace

**Keys and connectors → Marketplace** lists every community connector in the
operator's signed registry, with its publisher keys, digest, and network hosts.
A workspace admin clicks **Install** to add a connector to the column catalog
of that workspace, or **Remove** to take it out again.

- The list comes only from the registry that the operator signs. Installing
  never adds code to the server.
- A new column can use a community connector only after the workspace installs
  it. Existing columns keep running.
- **Upgrade note:** a workspace that already used community connectors must
  install them once before it can make new columns with them.
