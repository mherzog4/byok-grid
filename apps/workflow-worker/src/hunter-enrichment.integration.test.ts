import {
  getBuiltInConnectorManifest,
  projectConnectorCapability,
} from '@byok-table/connectors';
import {
  cellRuns,
  cells,
  createSqliteConnectorActionColumn,
  createSqliteEncryptedCredential,
  createSqliteGridRow,
  createSqliteWorkspaceTable,
  migrateSqliteDatabase,
  openSqliteDatabase,
  queueSqliteEnrichmentCellRun,
  writeSqliteGridCell,
  type SqliteDatabaseHandle,
} from '@byok-table/db';
import { parseMasterKeyRing } from '@byok-table/security';
import { eq } from 'drizzle-orm';
import { randomBytes, randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { executeSqliteCellRun } from './execute-cell-run';

const userId = '00000000-0000-4000-8000-000000000611';
const workspaceId = '00000000-0000-4000-8000-000000000612';

describe('Hunter enrichment execution identity', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;
  let masterKeys: ReturnType<typeof parseMasterKeyRing>;

  beforeEach(async () => {
    databasePath = join(
      tmpdir(),
      `byok-grid-hunter-enrichment-${randomUUID()}.sqlite`
    );
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    await migrateSqliteDatabase(handle.db);
    await handle.client.executeMultiple(`
      insert into users (id, email, name)
        values ('${userId}', 'hunter-worker@example.test', 'Hunter Worker');
      insert into workspaces (id, name, slug)
        values ('${workspaceId}', 'Hunter Worker', 'hunter-worker');
      insert into workspace_members (workspace_id, user_id, role)
        values ('${workspaceId}', '${userId}', 'owner');
    `);
    masterKeys = parseMasterKeyRing(
      'hunter-worker-v1',
      randomBytes(32).toString('base64')
    );
  });

  afterEach(() => {
    masterKeys.current.value.fill(0);
    handle.close();
    for (const suffix of ['', '-shm', '-wal']) {
      rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });

  it('queues and executes a column pinned to the historical 1.1.0 manifest', async () => {
    const manifest = getBuiltInConnectorManifest('hunter', '1.1.0');
    const action = manifest?.actions.find(
      (candidate) => candidate.id === 'domain_search'
    );
    if (!manifest || !action || action.hostPolicy.kind !== 'fixed') {
      throw new Error('The historical Hunter manifest is unavailable.');
    }
    const manifestSha256 = projectConnectorCapability(manifest).manifestSha256;
    const table = await createSqliteWorkspaceTable(handle.db, {
      firstColumnName: 'Domain',
      firstColumnValueType: 'text',
      name: 'Hunter prospects',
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
    const credential = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'hunter',
      masterKey: masterKeys.current,
      name: 'Historical Hunter key',
      secret: { apiKey: 'historical-hunter-key' },
      userId,
      workspaceId,
    });
    const column = await createSqliteConnectorActionColumn(handle.db, {
      actionId: action.id,
      allowedHosts: action.hostPolicy.hosts,
      connectorId: manifest.id,
      connectorVersion: manifest.version,
      credentialId: credential.id,
      inputBindings: {
        domain: { columnId: table.firstColumn.id, kind: 'column' },
      },
      manifestSha256,
      name: 'Historical Hunter result',
      outputValueType: 'json',
      protocolVersion: manifest.protocolVersion,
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
    const fetch = vi.fn<typeof globalThis.fetch>(async (request) => {
      const url = new URL(String(request));
      expect(url.searchParams.get('domain')).toBe('acme.example');
      expect(url.searchParams.get('limit')).toBe('10');
      expect(url.searchParams.get('api_key')).toBe('historical-hunter-key');
      return new Response(
        JSON.stringify({
          data: { domain: 'acme.example', emails: [] },
          meta: { limit: 10, offset: 0, results: 0 },
        }),
        { headers: { 'content-type': 'application/json' }, status: 200 }
      );
    });

    const [stored] = await handle.db
      .select()
      .from(cellRuns)
      .where(eq(cellRuns.id, queued.runId));
    expect(stored).toMatchObject({
      connectorVersion: '1.1.0',
      manifestSha256,
      protocolVersion: '1.2',
      status: 'queued',
    });
    await expect(
      executeSqliteCellRun(queued, 0, {
        db: handle.db,
        fetch,
        masterKeys,
      })
    ).resolves.toEqual({ runId: queued.runId, status: 'succeeded' });
    expect(fetch).toHaveBeenCalledOnce();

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
