import {
  cellRuns,
  cells,
  createSqliteConnectorActionColumn,
  createSqliteEncryptedCredential,
  createSqliteGridRow,
  createSqliteWorkspaceTable,
  migrateSqliteDatabase,
  openSqliteDatabase,
  type SqliteDatabaseHandle,
} from '@byok-table/db';
import { parseMasterKey } from '@byok-table/security';
import { randomBytes, randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRunEvidenceHandler } from './handler';

const ownerId = '00000000-0000-4000-8000-000000000081';
const outsiderId = '00000000-0000-4000-8000-000000000082';
const workspaceId = '00000000-0000-4000-8000-000000000083';
const foreignWorkspaceId = '00000000-0000-4000-8000-000000000084';

describe('connector run evidence route data seam', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;
  let masterKey: ReturnType<typeof parseMasterKey>;

  beforeEach(async () => {
    databasePath = join(
      tmpdir(),
      `byok-grid-evidence-route-${randomUUID()}.sqlite`
    );
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    await migrateSqliteDatabase(handle.db);
    await handle.client.executeMultiple(`
      insert into users (id, email, name) values
        ('${ownerId}', 'owner@example.test', 'Owner'),
        ('${outsiderId}', 'outsider@example.test', 'Outsider');
      insert into workspaces (id, name, slug) values
        ('${workspaceId}', 'Owner Workspace', 'owner-workspace'),
        ('${foreignWorkspaceId}', 'Foreign Workspace', 'foreign-workspace');
      insert into workspace_members (workspace_id, user_id, role) values
        ('${workspaceId}', '${ownerId}', 'owner'),
        ('${foreignWorkspaceId}', '${outsiderId}', 'owner');
    `);
    masterKey = parseMasterKey(
      'evidence-route-test-v1',
      randomBytes(32).toString('base64')
    );
  });

  afterEach(() => {
    masterKey.value.fill(0);
    handle.close();
    for (const suffix of ['', '-shm', '-wal']) {
      rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });

  it('enforces workspace, table, row, and run scope and exports only safe fields', async () => {
    const primary = await createRunFixture(workspaceId, ownerId, 'primary');
    const otherRow = await createRunFixture(
      workspaceId,
      ownerId,
      'other-row',
      primary.tableId
    );
    const otherTable = await createRunFixture(
      workspaceId,
      ownerId,
      'other-table'
    );
    const foreign = await createRunFixture(
      foreignWorkspaceId,
      outsiderId,
      'foreign'
    );
    const GET = createRunEvidenceHandler({
      db: handle.db,
      getUser: async () => ({ id: ownerId }),
      unexpectedError: () =>
        Response.json({ error: 'Unexpected.' }, { status: 500 }),
    });

    for (const scope of [
      foreign,
      { ...primary, runId: otherTable.runId },
      { ...primary, runId: otherRow.runId },
      { ...primary, runId: randomUUID() },
    ]) {
      const response = await GET(new Request('http://localhost/evidence'), {
        params: Promise.resolve(scope),
      });
      expect(response.status).toBe(404);
    }

    const response = await GET(new Request('http://localhost/evidence'), {
      params: Promise.resolve(primary),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('content-disposition')).toContain(
      primary.runId
    );
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    const body = await response.json();
    expect(body).toMatchObject({
      identity: {
        artifactSha256: 'a'.repeat(64),
        publisherKeyIds: ['publisher_a'],
        registrySha256: 'c'.repeat(64),
      },
      runId: primary.runId,
      status: 'succeeded',
    });
    expect(body).not.toHaveProperty('credentialId');
    expect(body).not.toHaveProperty('input');
    expect(body).not.toHaveProperty('output');
    const serialized = JSON.stringify(body);
    for (const sentinel of [
      'credential-secret',
      'person@example.test',
      'raw-input-secret',
      'raw-output-secret',
    ]) {
      expect(serialized).not.toContain(sentinel);
    }
  });

  it('rejects an unauthenticated request before reading evidence', async () => {
    const GET = createRunEvidenceHandler({
      db: handle.db,
      getUser: async () => null,
      unexpectedError: () =>
        Response.json({ error: 'Unexpected.' }, { status: 500 }),
    });
    const response = await GET(new Request('http://localhost/evidence'), {
      params: Promise.resolve({
        columnId: randomUUID(),
        rowId: randomUUID(),
        runId: randomUUID(),
        tableId: randomUUID(),
        workspaceId,
      }),
    });
    expect(response.status).toBe(401);
  });

  async function createRunFixture(
    fixtureWorkspaceId: string,
    userId: string,
    label: string,
    existingTableId?: string
  ) {
    const table = existingTableId
      ? { id: existingTableId }
      : await createSqliteWorkspaceTable(handle.db, {
          firstColumnName: 'Domain',
          firstColumnValueType: 'text',
          name: `Evidence ${label}`,
          userId,
          workspaceId: fixtureWorkspaceId,
        });
    const sourceColumn = await handle.client.execute({
      args: [fixtureWorkspaceId, table.id],
      sql: "select id from columns where workspace_id = ? and table_id = ? and kind = 'input' order by created_at limit 1",
    });
    const sourceColumnId = String(sourceColumn.rows[0]?.id);
    const column = await createSqliteConnectorActionColumn(handle.db, {
      actionId: 'domain_search',
      connectorId: 'hunter',
      connectorVersion: '1.1.0',
      credentialId: null,
      inputBindings: {
        domain: { columnId: sourceColumnId, kind: 'column' },
      },
      manifestSha256: 'b'.repeat(64),
      name: `Hunter ${label}`,
      outputValueType: 'json',
      protocolVersion: '1.2',
      tableId: table.id,
      userId,
      workspaceId: fixtureWorkspaceId,
    });
    const row = await createSqliteGridRow(handle.db, {
      tableId: table.id,
      userId,
      workspaceId: fixtureWorkspaceId,
    });
    const [cell] = await handle.db
      .insert(cells)
      .values({
        columnId: column.id,
        rowId: row.id,
        tableId: table.id,
        workspaceId: fixtureWorkspaceId,
      })
      .returning({ id: cells.id });
    if (!cell) throw new Error('The fixture cell was not created.');
    const credential = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'hunter',
      masterKey,
      name: `Credential ${label}`,
      secret: { apiKey: 'credential-secret' },
      userId,
      workspaceId: fixtureWorkspaceId,
    });
    const runId = randomUUID();
    const now = new Date();
    await handle.db.insert(cellRuns).values({
      actionId: 'domain_search',
      allowedHosts: ['api.hunter.io'],
      artifactSha256: 'a'.repeat(64),
      attempt: 1,
      cellId: cell.id,
      connectorId: 'hunter',
      connectorVersion: '1.1.0',
      credentialId: credential.id,
      evidence: {
        limitations: ['provider_usage_unavailable'],
        usage: null,
        verifiedCommunityIdentity: {
          artifactSha256: 'a'.repeat(64),
          publisherKeyIds: ['publisher_a'],
          registrySha256: 'c'.repeat(64),
        },
        version: 1,
      },
      finishedAt: now,
      id: runId,
      input: { email: 'person@example.test', token: 'raw-input-secret' },
      inputFingerprint: 'safe-fingerprint',
      manifestSha256: 'b'.repeat(64),
      observedAt: now,
      output: { secret: 'raw-output-secret' },
      protocolVersion: '1.2',
      publisherKeyIds: ['publisher_a'],
      registrySha256: 'c'.repeat(64),
      resultOutcome: 'match',
      startedAt: now,
      status: 'succeeded',
      workspaceId: fixtureWorkspaceId,
    });
    return {
      columnId: column.id,
      rowId: row.id,
      runId,
      tableId: table.id,
      workspaceId: fixtureWorkspaceId,
    };
  }
});
