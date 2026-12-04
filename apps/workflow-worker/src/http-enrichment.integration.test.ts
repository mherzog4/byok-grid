import {
  getBuiltInConnectorManifest,
  projectConnectorCapability,
} from '@byok-grid/connectors';
import {
  createSqliteGridRow,
  createSqliteHttpEnrichmentColumn,
  createSqliteWorkspaceTable,
  migrateSqliteDatabase,
  openSqliteDatabase,
  queueSqliteEnrichmentCellRun,
  writeSqliteGridCell,
  type SqliteDatabase,
  type SqliteDatabaseHandle,
} from '@byok-grid/db';
import { cellRuns, cells } from '@byok-grid/db/sqlite/schema';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const testState = vi.hoisted(() => ({
  workflowDb: undefined as SqliteDatabase | undefined,
}));

vi.mock('./config', () => ({
  workflowWorkerConfig: {
    BYOK_GRID_ADDITIONAL_MASTER_KEYS: undefined,
    BYOK_GRID_MASTER_KEY: Buffer.alloc(32, 7).toString('base64'),
    BYOK_GRID_MASTER_KEY_ID: 'test-v1',
    CONNECTOR_RUNNER_SHARED_SECRET: undefined,
    CONNECTOR_RUNNER_URL: undefined,
  },
}));
vi.mock('./database', () => ({
  get workflowDb() {
    if (!testState.workflowDb) throw new Error('The test database is missing.');
    return testState.workflowDb;
  },
}));
vi.mock('@byok-grid/connectors', async (importOriginal) => {
  const connectors =
    await importOriginal<typeof import('@byok-grid/connectors')>();
  return {
    ...connectors,
    guardedEgressFetch: vi.fn(
      async () =>
        new Response(JSON.stringify({ company: 'Acme' }), {
          headers: { 'content-type': 'application/json' },
          status: 200,
        })
    ),
  };
});

import { executeSqliteCellRun } from './execute-cell-run';

const userId = '00000000-0000-4000-8000-000000000601';
const workspaceId = '00000000-0000-4000-8000-000000000602';

describe('HTTP enrichment execution identity', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;

  beforeEach(async () => {
    databasePath = join(
      tmpdir(),
      `byok-grid-http-enrichment-${randomUUID()}.sqlite`
    );
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    testState.workflowDb = handle.db;
    await migrateSqliteDatabase(handle.db);
    await handle.client.executeMultiple(`
      insert into users (id, email, name)
        values ('${userId}', 'http-worker@example.test', 'HTTP Worker');
      insert into workspaces (id, name, slug)
        values ('${workspaceId}', 'HTTP Worker', 'http-worker');
      insert into workspace_members (workspace_id, user_id, role)
        values ('${workspaceId}', '${userId}', 'owner');
    `);
  });

  afterEach(() => {
    testState.workflowDb = undefined;
    handle.close();
    for (const suffix of ['', '-shm', '-wal']) {
      rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });

  it('queues and executes the current HTTP manifest without an identity mismatch', async () => {
    const manifest = getBuiltInConnectorManifest('http');
    if (!manifest) throw new Error('The HTTP connector manifest is missing.');
    expect(manifest.version).toBe('1.1.0');
    const manifestSha256 = projectConnectorCapability(manifest).manifestSha256;
    const table = await createSqliteWorkspaceTable(handle.db, {
      firstColumnName: 'Domain',
      firstColumnValueType: 'text',
      name: 'HTTP prospects',
      userId,
      workspaceId,
    });
    const row = await createSqliteGridRow(handle.db, {
      tableId: table.id,
      userId,
      workspaceId,
    });
    await writeSqliteGridCell(handle.db, {
      columnId: table.firstColumn.id,
      expectedVersion: 0,
      rowId: row.id,
      tableId: table.id,
      userId,
      value: { type: 'text', value: 'acme.example' },
      workspaceId,
    });
    const column = await createSqliteHttpEnrichmentColumn(handle.db, {
      baseUrl: 'https://api.example.test/company',
      connectorVersion: manifest.version,
      credentialId: null,
      inputColumnId: table.firstColumn.id,
      manifestSha256,
      name: 'Firmographics',
      queryParameter: 'domain',
      tableId: table.id,
      userId,
      workspaceId,
    });
    const queued = await queueSqliteEnrichmentCellRun(handle.db, {
      columnId: column.id,
      rowId: row.id,
      tableId: table.id,
      userId,
      workspaceId,
    });

    const [stored] = await handle.db
      .select()
      .from(cellRuns)
      .where(eq(cellRuns.id, queued.runId));
    expect(stored).toMatchObject({
      connectorId: 'http',
      connectorVersion: '1.1.0',
      manifestSha256,
      status: 'queued',
    });

    await expect(executeSqliteCellRun(queued, 0)).resolves.toEqual({
      runId: queued.runId,
      status: 'succeeded',
    });
    const [completedRun] = await handle.db
      .select()
      .from(cellRuns)
      .where(eq(cellRuns.id, queued.runId));
    const [completedCell] = await handle.db
      .select()
      .from(cells)
      .where(eq(cells.id, queued.cellId));
    expect(completedRun).toMatchObject({
      connectorVersion: '1.1.0',
      manifestSha256,
      status: 'succeeded',
    });
    expect(completedCell).toMatchObject({ status: 'succeeded' });
  });
});
