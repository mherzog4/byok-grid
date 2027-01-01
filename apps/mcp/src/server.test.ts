import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it, vi } from 'vitest';
import { createGridApi } from './api';
import { createGridMcpServer } from './server';

const workspace = 'ws-1';
const table = '11111111-1111-4111-8111-111111111111';
const column = '22222222-2222-4222-8222-222222222222';
const digest = 'a'.repeat(64);

async function connect(fetch: typeof globalThis.fetch) {
  const server = createGridMcpServer(
    createGridApi({ baseUrl: 'http://127.0.0.1:3000', fetch })
  );
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(clientTransport);
  return client;
}

describe('byok-grid MCP server', () => {
  it('exposes no destructive or budget-editing tool', async () => {
    const client = await connect(vi.fn());
    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name);
    expect(names).toContain('preview_bulk_run');
    expect(names).toContain('start_bulk_run');
    expect(
      names.some(
        (name) =>
          /delete|archive|purge|budget/.test(name) && name !== 'get_spend'
      )
    ).toBe(false);
    expect(
      tools.find((tool) => tool.name === 'preview_bulk_run')?.annotations
        ?.readOnlyHint
    ).toBe(true);
  });

  it('starts a bulk run only with the previewed digest, as a headless request', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
      expect(String(url)).toBe(
        `http://127.0.0.1:3000/api/workspaces/${workspace}/tables/${table}/columns/${column}/bulk-runs`
      );
      const headers = new Headers(init?.headers);
      expect(headers.has('origin')).toBe(false);
      expect(headers.has('cookie')).toBe(false);
      expect(JSON.parse(String(init?.body))).toEqual({
        expectedSelectedRows: 12,
        expectedSelectionDigest: digest,
        mode: 'pending',
        rowLimit: 100,
      });
      return new Response(JSON.stringify({ id: 'batch-1', status: 'queued' }), {
        status: 202,
      });
    });
    const client = await connect(fetch);
    const result = await client.callTool({
      arguments: {
        column_id: column,
        expected_rows: 12,
        selection_digest: digest,
        table_id: table,
        workspace_id: workspace,
      },
      name: 'start_bulk_run',
    });
    expect(result.isError).toBeFalsy();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('reports a changed selection as a tool error', async () => {
    const client = await connect(
      vi.fn<typeof globalThis.fetch>(
        async () =>
          new Response(
            JSON.stringify({ error: 'The selected rows changed.' }),
            { status: 409 }
          )
      )
    );
    const result = await client.callTool({
      arguments: {
        column_id: column,
        expected_rows: 1,
        selection_digest: digest,
        table_id: table,
        workspace_id: workspace,
      },
      name: 'start_bulk_run',
    });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain(
      'The selected rows changed.'
    );
  });
});
