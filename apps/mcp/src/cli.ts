#!/usr/bin/env -S npx tsx
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { compactSnapshot, createGridApi, defaultBaseUrl } from './api';

const usage = `byok-table — command line for a running byok-table (${defaultBaseUrl()})

  byok-table workspaces
  byok-table tables  --workspace <id>
  byok-table read    --workspace <id> --table <id> [--limit 50] [--view <id>]
  byok-table run     --workspace <id> --table <id> --column <id> [--mode pending|all] [--limit 100] [--view <id>] [--yes]
  byok-table spend   --workspace <id>

"run" shows the preview (rows, requests, token ceiling) and asks before it
spends anything. It starts exactly the previewed rows.
Set BYOK_TABLE_URL to reach another instance. The legacy byok-grid command and
BYOK_GRID_URL name remain available during the transition.`;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    column: { type: 'string' },
    limit: { type: 'string' },
    mode: { type: 'string' },
    table: { type: 'string' },
    view: { type: 'string' },
    workspace: { type: 'string' },
    yes: { type: 'boolean' },
  },
});
const api = createGridApi({ baseUrl: defaultBaseUrl() });
const need = (name: 'column' | 'table' | 'workspace') => {
  const value = values[name];
  if (!value) throw new Error(`--${name} is required.\n\n${usage}`);
  return value;
};
const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));

try {
  switch (positionals[0]) {
    case 'workspaces':
      print(await api.listWorkspaces());
      break;
    case 'tables':
      print(await api.listTables(need('workspace')));
      break;
    case 'read':
      print(
        compactSnapshot(
          await api.readTable(need('workspace'), need('table'), {
            limit: Number(values.limit ?? 50),
            viewId: values.view,
          })
        )
      );
      break;
    case 'run': {
      const selection = {
        mode: values.mode === 'all' ? ('all' as const) : ('pending' as const),
        rowLimit: Number(values.limit ?? 100),
        viewId: values.view,
      };
      const [workspace, table, column] = [
        need('workspace'),
        need('table'),
        need('column'),
      ];
      const preview = (await api.previewBulkRun(
        workspace,
        table,
        column,
        selection
      )) as {
        selectedRows: number;
        selectionDigest: string;
      };
      print(preview);
      if (preview.selectedRows === 0) {
        console.log('No rows to run.');
        break;
      }
      if (!values.yes) {
        const prompt = createInterface({
          input: process.stdin,
          output: process.stdout,
        });
        const answer = await prompt.question(
          `Run ${preview.selectedRows} rows on your key? [y/N] `
        );
        prompt.close();
        if (answer.trim().toLowerCase() !== 'y') {
          console.log('Cancelled. Nothing ran.');
          break;
        }
      }
      print(
        await api.startBulkRun(workspace, table, column, {
          ...selection,
          expectedSelectedRows: preview.selectedRows,
          expectedSelectionDigest: preview.selectionDigest,
        })
      );
      break;
    }
    case 'spend':
      print(await api.spend(need('workspace')));
      break;
    default:
      console.log(usage);
      process.exitCode = positionals[0] ? 1 : 0;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
