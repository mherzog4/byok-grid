import {
  cellRuns,
  createSqliteConnectorActionColumn,
  createSqliteGridRow,
  createSqliteWorkspaceTable,
  migrateSqliteDatabase,
  openSqliteDatabase,
  outboxEvents,
  queueSqliteEnrichmentCellRun,
  type SqliteDatabaseHandle,
} from '@byok-table/db';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRunEvidenceHandler } from './[runId]/evidence/handler';
import { createRunHistoryHandler } from './handler';

const ownerId = '00000000-0000-4000-8000-000000000091';
const outsiderId = '00000000-0000-4000-8000-000000000092';
const workspaceId = '00000000-0000-4000-8000-000000000093';
const foreignWorkspaceId = '00000000-0000-4000-8000-000000000094';

describe('connector run history route', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;

  beforeEach(async () => {
    databasePath = join(
      tmpdir(),
      `byok-grid-run-history-route-${randomUUID()}.sqlite`
    );
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    await migrateSqliteDatabase(handle.db);
    await handle.client.executeMultiple(`
      insert into users (id, email, name) values
        ('${ownerId}', 'history-owner@example.test', 'History Owner'),
        ('${outsiderId}', 'history-outsider@example.test', 'History Outsider');
      insert into workspaces (id, name, slug) values
        ('${workspaceId}', 'History Workspace', 'history-workspace'),
        ('${foreignWorkspaceId}', 'Foreign History', 'foreign-history');
      insert into workspace_members (workspace_id, user_id, role) values
        ('${workspaceId}', '${ownerId}', 'owner'),
        ('${foreignWorkspaceId}', '${outsiderId}', 'owner');
    `);
  });

  afterEach(() => {
    handle.close();
    for (const suffix of ['', '-shm', '-wal']) {
      rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });

  it('paginates descending by createdAt and id without gaps across equal timestamps', async () => {
    const primary = await createHistoryFixture(workspaceId, ownerId, 25);
    await createHistoryFixture(foreignWorkspaceId, outsiderId, 3);
    const GET = createRunHistoryHandler({
      db: handle.db,
      getUser: async () => ({ id: ownerId }),
      unexpectedError: () =>
        Response.json({ error: 'Unexpected.' }, { status: 500 }),
    });

    const firstResponse = await GET(new Request('http://localhost/runs'), {
      params: Promise.resolve(primary.scope),
    });
    expect(firstResponse.status).toBe(200);
    expect(firstResponse.headers.get('cache-control')).toBe(
      'private, no-store'
    );
    const first = (await firstResponse.json()) as RunHistoryResponse;
    expect(first.runs).toHaveLength(20);
    expect(first.nextCursor).toEqual(expect.any(String));
    expect(first.nextCursor).not.toContain(first.runs.at(-1)?.runId);

    const secondResponse = await GET(
      new Request(
        `http://localhost/runs?cursor=${encodeURIComponent(first.nextCursor ?? '')}`
      ),
      { params: Promise.resolve(primary.scope) }
    );
    expect(secondResponse.status).toBe(200);
    const second = (await secondResponse.json()) as RunHistoryResponse;
    expect(second.runs).toHaveLength(5);
    expect(second.nextCursor).toBeNull();

    const runIds = [...first.runs, ...second.runs].map((run) => run.runId);
    expect(runIds).toEqual([...primary.runIds].reverse());
    expect(new Set(runIds).size).toBe(25);

    const foreignResponse = await GET(new Request('http://localhost/runs'), {
      params: Promise.resolve({
        ...primary.scope,
        workspaceId: foreignWorkspaceId,
      }),
    });
    expect(await foreignResponse.json()).toEqual({
      nextCursor: null,
      runs: [],
    });
    const outsiderGET = createRunHistoryHandler({
      db: handle.db,
      getUser: async () => ({ id: outsiderId }),
      unexpectedError: () =>
        Response.json({ error: 'Unexpected.' }, { status: 500 }),
    });
    const outsiderResponse = await outsiderGET(
      new Request('http://localhost/runs'),
      { params: Promise.resolve(primary.scope) }
    );
    expect(await outsiderResponse.json()).toEqual({
      nextCursor: null,
      runs: [],
    });

    const olderRun = second.runs[0];
    expect(olderRun).toBeDefined();
    const evidenceGET = createRunEvidenceHandler({
      db: handle.db,
      getUser: async () => ({ id: ownerId }),
      unexpectedError: () =>
        Response.json({ error: 'Unexpected.' }, { status: 500 }),
    });
    const evidenceResponse = await evidenceGET(
      new Request('http://localhost/evidence'),
      {
        params: Promise.resolve({
          ...primary.scope,
          runId: olderRun?.runId ?? '',
        }),
      }
    );
    expect(evidenceResponse.status).toBe(200);
    expect((await evidenceResponse.json()).runId).toBe(olderRun?.runId);
  });

  it('requires authentication and rejects malformed cursors', async () => {
    const fixture = await createHistoryFixture(workspaceId, ownerId, 1);
    const unauthenticatedGET = createRunHistoryHandler({
      db: handle.db,
      getUser: async () => null,
      unexpectedError: () =>
        Response.json({ error: 'Unexpected.' }, { status: 500 }),
    });
    const unauthenticated = await unauthenticatedGET(
      new Request('http://localhost/runs'),
      { params: Promise.resolve(fixture.scope) }
    );
    expect(unauthenticated.status).toBe(401);

    const authenticatedGET = createRunHistoryHandler({
      db: handle.db,
      getUser: async () => ({ id: ownerId }),
      unexpectedError: () =>
        Response.json({ error: 'Unexpected.' }, { status: 500 }),
    });
    const malformed = await authenticatedGET(
      new Request('http://localhost/runs?cursor=not-a-cursor'),
      { params: Promise.resolve(fixture.scope) }
    );
    expect(malformed.status).toBe(400);
  });

  async function createHistoryFixture(
    fixtureWorkspaceId: string,
    userId: string,
    runCount: number
  ) {
    const table = await createSqliteWorkspaceTable(handle.db, {
      firstColumnName: 'Domain',
      firstColumnValueType: 'text',
      name: `History ${fixtureWorkspaceId}`,
      userId,
      workspaceId: fixtureWorkspaceId,
    });
    const row = await createSqliteGridRow(handle.db, {
      tableId: table.id,
      userId,
      workspaceId: fixtureWorkspaceId,
    });
    const column = await createSqliteConnectorActionColumn(handle.db, {
      actionId: 'domain_search',
      allowedHosts: ['api.hunter.io'],
      connectorId: 'hunter',
      connectorVersion: '1.1.0',
      credentialId: null,
      inputBindings: { domain: { kind: 'literal', value: 'example.test' } },
      manifestSha256: 'a'.repeat(64),
      name: 'History result',
      outputValueType: 'json',
      protocolVersion: '1.2',
      tableId: table.id,
      userId,
      workspaceId: fixtureWorkspaceId,
    });
    const queued = await queueSqliteEnrichmentCellRun(handle.db, {
      columnId: column.id,
      rowId: row.id,
      tableId: table.id,
      userId,
      workspaceId: fixtureWorkspaceId,
    });
    await handle.db
      .delete(outboxEvents)
      .where(eq(outboxEvents.aggregateId, queued.runId));
    await handle.db.delete(cellRuns).where(eq(cellRuns.id, queued.runId));

    const createdAt = new Date('2026-01-02T03:04:05.000Z');
    const runNamespace = fixtureWorkspaceId.slice(-4);
    const runIds = Array.from(
      { length: runCount },
      (_, index) =>
        `00000000-0000-4000-8000-${runNamespace}${(index + 1)
          .toString(16)
          .padStart(8, '0')}`
    );
    if (runIds.length > 0) {
      await handle.db.insert(cellRuns).values(
        runIds.map((id) => ({
          actionId: 'domain_search',
          allowedHosts: ['api.hunter.io'],
          cellId: queued.cellId,
          connectorId: 'hunter',
          connectorVersion: '1.1.0',
          createdAt,
          id,
          input: { domain: 'example.test' },
          inputFingerprint: `fingerprint-${id}`,
          manifestSha256: 'a'.repeat(64),
          protocolVersion: '1.2',
          status: 'succeeded' as const,
          updatedAt: createdAt,
          workspaceId: fixtureWorkspaceId,
        }))
      );
    }
    return {
      runIds,
      scope: {
        columnId: column.id,
        rowId: row.id,
        tableId: table.id,
        workspaceId: fixtureWorkspaceId,
      },
    };
  }
});

type RunHistoryResponse = {
  nextCursor: string | null;
  runs: Array<{ runId: string }>;
};
