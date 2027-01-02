import {
  createSqliteWorkflow,
  createSqliteWorkflowRun,
  migrateSqliteDatabase,
  openSqliteDatabase,
  publishSqliteWorkflow,
  workflowRuns,
  workflowStepRuns,
  type SqliteDatabaseHandle,
} from '@byok-table/db';
import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createWorkflowRunHistoryHandler } from './handler';

const userId = '00000000-0000-4000-8000-000000000071';
const workspaceId = '00000000-0000-4000-8000-000000000072';
const triggerId = '00000000-0000-4000-8000-000000000073';
const destinationId = '00000000-0000-4000-8000-000000000074';
const tableId = '00000000-0000-4000-8000-000000000075';

describe('workflow run history route', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;
  let workflowId: string;

  beforeEach(async () => {
    databasePath = join(
      tmpdir(),
      `byok-grid-workflow-run-route-${randomUUID()}.sqlite`
    );
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    await migrateSqliteDatabase(handle.db);
    await handle.client.executeMultiple(`
      insert into users (id, email, name)
        values ('${userId}', 'workflow-route@example.test', 'Route Owner');
      insert into workspaces (id, name, slug)
        values ('${workspaceId}', 'Workflow Route', 'workflow-route');
      insert into workspace_members (workspace_id, user_id, role)
        values ('${workspaceId}', '${userId}', 'owner');
      insert into data_tables (id, workspace_id, name)
        values ('${tableId}', '${workspaceId}', 'Workflow source');
      insert into credentials (id, workspace_id, name, connector_id, encrypted_value)
        values ('00000000-0000-4000-8000-000000000078', '${workspaceId}', 'Signing', 'webhook', '{}');
      insert into webhook_destinations (id, workspace_id, table_id, created_by_user_id, name, endpoint_url, signing_credential_id)
        values ('00000000-0000-4000-8000-000000000077', '${workspaceId}', '${tableId}', '${userId}', 'Destination', 'https://example.test/workflow', '00000000-0000-4000-8000-000000000078');
    `);
    const workflow = await createSqliteWorkflow(handle.db, {
      graph: workflowGraph(),
      name: 'Route workflow',
      userId,
      workspaceId,
    });
    workflowId = workflow.id;
    await publishSqliteWorkflow(handle.db, {
      expectedRevision: workflow.draftRevision,
      userId,
      workflowId,
      workspaceId,
    });
  });

  afterEach(() => {
    handle.close();
    for (const suffix of ['', '-shm', '-wal']) {
      rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });

  it('returns the private bounded projection for a valid limit', async () => {
    const run = await createSqliteWorkflowRun(handle.db, {
      userId,
      workflowId,
      workspaceId,
    });
    const rows = Array.from({ length: 6 }, (_, index) => ({
      rowId: `00000000-0000-4000-8000-${(index + 401)
        .toString()
        .padStart(12, '0')}`,
      tableId,
    }));
    await handle.db
      .update(workflowStepRuns)
      .set({
        output: {
          privateProviderOutput: 'must not leave the database',
          rows: { rows, schemaVersion: 1 },
        },
      })
      .where(
        and(
          eq(workflowStepRuns.runId, run.id),
          eq(workflowStepRuns.stepId, triggerId)
        )
      );
    await handle.db
      .update(workflowStepRuns)
      .set({ output: { deliveredRows: 6, destinationId: 'private' } })
      .where(
        and(
          eq(workflowStepRuns.runId, run.id),
          eq(workflowStepRuns.stepId, destinationId)
        )
      );
    const GET = createWorkflowRunHistoryHandler({
      db: handle.db,
      errorResponse: () =>
        Response.json({ error: 'Unexpected.' }, { status: 500 }),
      getUser: async () => ({ id: userId }),
    });

    const response = await GET(
      new Request('http://localhost/workflow-runs?limit=1'),
      { params: Promise.resolve({ workflowId, workspaceId }) }
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const body = await response.json();
    expect(body.nextCursor).toBeNull();
    expect(body.runs).toHaveLength(1);
    expect(body.runs[0].steps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          destinationRowCount: null,
          outputSummary: [
            {
              gridContext: {
                searchQuery: null,
                tableId,
                triggerNodeId: triggerId,
                viewId: null,
              },
              handle: 'rows',
              rowCount: 6,
              sampleRows: rows.slice(0, 5),
              truncated: true,
            },
          ],
          stepId: triggerId,
        }),
        expect.objectContaining({
          destinationRowCount: 6,
          outputSummary: [],
          stepId: destinationId,
        }),
      ])
    );
    expect(JSON.stringify(body)).not.toContain('must not leave the database');
    expect(JSON.stringify(body)).not.toContain('"destinationId"');
    expect(body.runs[0].steps[0]).not.toHaveProperty('output');
  });

  it('returns descending keyset pages without repeating runs', async () => {
    const runs = await Promise.all(
      Array.from({ length: 3 }, () =>
        createSqliteWorkflowRun(handle.db, {
          userId,
          workflowId,
          workspaceId,
        })
      )
    );
    for (const [index, run] of runs.entries()) {
      await handle.db
        .update(workflowRuns)
        .set({ createdAt: new Date(`2030-01-01T12:00:0${index}.000Z`) })
        .where(eq(workflowRuns.id, run.id));
    }
    const GET = createWorkflowRunHistoryHandler({
      db: handle.db,
      errorResponse: () =>
        Response.json({ error: 'Unexpected.' }, { status: 500 }),
      getUser: async () => ({ id: userId }),
    });

    const firstResponse = await GET(
      new Request('http://localhost/workflow-runs?limit=2'),
      { params: Promise.resolve({ workflowId, workspaceId }) }
    );
    const first = await firstResponse.json();
    expect(first.runs.map((run: { id: string }) => run.id)).toEqual([
      runs[2]?.id,
      runs[1]?.id,
    ]);
    expect(first.nextCursor).toBeTypeOf('string');

    const secondResponse = await GET(
      new Request(
        `http://localhost/workflow-runs?limit=2&cursor=${encodeURIComponent(first.nextCursor)}`
      ),
      { params: Promise.resolve({ workflowId, workspaceId }) }
    );
    const second = await secondResponse.json();
    expect(second).toMatchObject({ nextCursor: null });
    expect(second.runs.map((run: { id: string }) => run.id)).toEqual([
      runs[0]?.id,
    ]);
  });

  it.each(['0', '101', '1.5', 'not-a-number'])(
    'rejects invalid limit %s',
    async (limit) => {
      const GET = createWorkflowRunHistoryHandler({
        db: handle.db,
        errorResponse: () =>
          Response.json({ error: 'Unexpected.' }, { status: 500 }),
        getUser: async () => ({ id: userId }),
      });
      const response = await GET(
        new Request(`http://localhost/workflow-runs?limit=${limit}`),
        { params: Promise.resolve({ workflowId, workspaceId }) }
      );

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: 'The run history limit must be between 1 and 100.',
      });
    }
  );
});

function workflowGraph() {
  return {
    edges: [
      {
        id: '00000000-0000-4000-8000-000000000076',
        sourceHandle: 'rows',
        sourceNodeId: triggerId,
        targetHandle: 'rows',
        targetNodeId: destinationId,
      },
    ],
    nodes: [
      {
        configuration: { searchQuery: null, tableId, viewId: null },
        id: triggerId,
        kind: 'trigger.table_rows',
        name: 'Rows',
        position: { x: 0, y: 0 },
      },
      {
        configuration: {
          destinationId: '00000000-0000-4000-8000-000000000077',
        },
        id: destinationId,
        kind: 'destination.send_webhook',
        name: 'Send',
        position: { x: 250, y: 0 },
      },
    ],
    schemaVersion: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}
