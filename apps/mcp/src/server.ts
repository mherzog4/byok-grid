#!/usr/bin/env -S npx tsx
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  compactSnapshot,
  createGridApi,
  defaultBaseUrl,
  type GridApi,
} from './api';

/**
 * Safety model (the server enforces it; these tools only expose it):
 * - Paid work runs only through preview → start. `start_bulk_run` must quote
 *   the digest and row count from `preview_bulk_run`; if the rows changed,
 *   the API answers 409 and nothing runs.
 * - Deployment ceilings and workspace budgets apply to every run.
 * - No tool deletes data, changes the schema, or edits budgets.
 * - Cell writes and restores carry the cell version, so a stale agent cannot
 *   overwrite a newer human edit.
 */
export function createGridMcpServer(api: GridApi) {
  const server = new McpServer({ name: 'byok-table', version: '0.1.0' });
  const id = z.string().uuid();
  const scope = { table_id: id, workspace_id: z.string().min(1) };
  const selection = {
    mode: z
      .enum(['pending', 'all'])
      .default('pending')
      .describe(
        'pending = only rows not yet enriched; all = re-run every selected row.'
      ),
    row_limit: z.number().int().min(1).max(10_000).default(100),
    search: z.string().min(3).max(120).optional(),
    view_id: id
      .optional()
      .describe('Saved view that filters and sorts the rows.'),
  };

  const tool = <T>(run: () => Promise<T>) =>
    run().then(
      (result) => ({
        content: [
          { text: JSON.stringify(result, null, 2), type: 'text' as const },
        ],
      }),
      (error: unknown) => ({
        content: [
          {
            text: `Error: ${error instanceof Error ? error.message : String(error)}`,
            type: 'text' as const,
          },
        ],
        isError: true,
      })
    );
  const readOnly = { annotations: { readOnlyHint: true } };

  server.registerTool(
    'list_workspaces',
    {
      ...readOnly,
      description:
        'List the workspaces in this byok-grid. Start here to get a workspace_id.',
    },
    () => tool(() => api.listWorkspaces())
  );

  server.registerTool(
    'list_tables',
    {
      ...readOnly,
      description: 'List the tables in a workspace.',
      inputSchema: { workspace_id: scope.workspace_id },
    },
    ({ workspace_id }) => tool(() => api.listTables(workspace_id))
  );

  server.registerTool(
    'read_table',
    {
      ...readOnly,
      description:
        'Read rows of a table. Cells are keyed by column name and include status and version. Use next_cursor to page.',
      inputSchema: {
        ...scope,
        cursor: z.string().optional(),
        limit: z.number().int().min(1).max(200).default(50),
        search: selection.search,
        view_id: selection.view_id,
      },
    },
    (input) =>
      tool(async () =>
        compactSnapshot(
          await api.readTable(input.workspace_id, input.table_id, {
            cursor: input.cursor,
            limit: input.limit,
            searchQuery: input.search,
            viewId: input.view_id,
          })
        )
      )
  );

  server.registerTool(
    'add_row',
    {
      description: 'Add one empty row to a table.',
      inputSchema: scope,
    },
    (input) => tool(() => api.addRow(input.workspace_id, input.table_id))
  );

  server.registerTool(
    'write_cell',
    {
      description:
        'Write one input cell. Pass the version from read_table (0 for an empty cell). A stale version fails and changes nothing.',
      inputSchema: {
        ...scope,
        column_id: id,
        expected_version: z.number().int().min(0),
        row_id: id,
        value: z.object({
          type: z.enum([
            'empty',
            'text',
            'number',
            'boolean',
            'timestamp',
            'json',
          ]),
          value: z.unknown(),
        }),
      },
    },
    (input) =>
      tool(() =>
        api.writeCell(
          input.workspace_id,
          input.table_id,
          input.row_id,
          input.column_id,
          {
            type: input.value.type,
            value: input.value.type === 'empty' ? null : input.value.value,
          },
          input.expected_version
        )
      )
  );

  server.registerTool(
    'run_cell',
    {
      description:
        "Run one enrichment cell (one provider request on the user's key). For many rows use preview_bulk_run.",
      inputSchema: { ...scope, column_id: id, row_id: id },
    },
    (input) =>
      tool(() =>
        api.runCell(
          input.workspace_id,
          input.table_id,
          input.row_id,
          input.column_id
        )
      )
  );

  server.registerTool(
    'preview_bulk_run',
    {
      ...readOnly,
      description:
        'Preview an enrichment run over many rows: selected rows, provider requests, and token ceiling. Show this to the user before you start the run. Returns the selectionDigest that start_bulk_run requires.',
      inputSchema: { ...scope, column_id: id, ...selection },
    },
    (input) =>
      tool(() =>
        api.previewBulkRun(
          input.workspace_id,
          input.table_id,
          input.column_id,
          {
            mode: input.mode,
            rowLimit: input.row_limit,
            searchQuery: input.search,
            viewId: input.view_id,
          }
        )
      )
  );

  server.registerTool(
    'start_bulk_run',
    {
      description:
        'Start exactly the run that preview_bulk_run showed. Pass the same selection plus selection_digest and expected_rows from the preview. If the rows changed, the run is refused; preview again.',
      inputSchema: {
        ...scope,
        column_id: id,
        expected_rows: z.number().int().min(0),
        selection_digest: z.string().regex(/^[0-9a-f]{64}$/),
        ...selection,
      },
    },
    (input) =>
      tool(() =>
        api.startBulkRun(input.workspace_id, input.table_id, input.column_id, {
          expectedSelectedRows: input.expected_rows,
          expectedSelectionDigest: input.selection_digest,
          mode: input.mode,
          rowLimit: input.row_limit,
          searchQuery: input.search,
          viewId: input.view_id,
        })
      )
  );

  server.registerTool(
    'bulk_run_status',
    {
      ...readOnly,
      description: 'Progress of a bulk run, including usage so far.',
      inputSchema: { ...scope, batch_id: id },
    },
    (input) =>
      tool(() =>
        api.bulkRunStatus(input.workspace_id, input.table_id, input.batch_id)
      )
  );

  server.registerTool(
    'cancel_bulk_run',
    {
      description:
        'Cancel the remaining work of a bulk run. Finished cells keep their values.',
      inputSchema: { ...scope, batch_id: id },
    },
    (input) =>
      tool(() =>
        api.cancelBulkRun(input.workspace_id, input.table_id, input.batch_id)
      )
  );

  server.registerTool(
    'cell_history',
    {
      ...readOnly,
      description:
        'Every run of one cell: provider, connector version and digest, tokens, latency, errors, and the value each run produced.',
      inputSchema: { ...scope, column_id: id, row_id: id },
    },
    (input) =>
      tool(() =>
        api.cellHistory(
          input.workspace_id,
          input.table_id,
          input.row_id,
          input.column_id
        )
      )
  );

  server.registerTool(
    'restore_cell',
    {
      description:
        'Put the value of an earlier successful run back into a cell. Pass the current cell version from cell_history.',
      inputSchema: {
        ...scope,
        column_id: id,
        expected_version: z.number().int().min(1),
        row_id: id,
        run_id: id,
      },
    },
    (input) =>
      tool(() =>
        api.restoreCell(
          input.workspace_id,
          input.table_id,
          input.row_id,
          input.column_id,
          input.run_id,
          input.expected_version
        )
      )
  );

  server.registerTool(
    'evaluate_columns',
    {
      ...readOnly,
      description:
        'Score AI or formula columns against an input column of known-correct answers. Use it to pick the best prompt or model before a large run.',
      inputSchema: {
        ...scope,
        candidate_column_ids: z.array(id).min(1).max(8),
        expected_column_id: id,
      },
    },
    (input) =>
      tool(() =>
        api.evaluateColumns(
          input.workspace_id,
          input.table_id,
          input.expected_column_id,
          input.candidate_column_ids
        )
      )
  );

  server.registerTool(
    'waterfall_insights',
    {
      ...readOnly,
      description:
        'Hit rate per provider for a waterfall column, and the order that needs the fewest paid requests.',
      inputSchema: { ...scope, column_id: id },
    },
    (input) =>
      tool(() =>
        api.waterfallInsights(
          input.workspace_id,
          input.table_id,
          input.column_id
        )
      )
  );

  server.registerTool(
    'get_spend',
    {
      ...readOnly,
      description:
        'Requests and tokens used per provider this day/month, with the budgets the user set. Agents cannot change budgets.',
      inputSchema: { workspace_id: scope.workspace_id },
    },
    ({ workspace_id }) => tool(() => api.spend(workspace_id))
  );

  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = createGridMcpServer(
    createGridApi({ baseUrl: defaultBaseUrl() })
  );
  await server.connect(new StdioServerTransport());
}
