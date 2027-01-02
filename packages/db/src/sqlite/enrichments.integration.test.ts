import {
  executeBuiltInAction,
  getBuiltInConnectorManifest,
  projectConnectorCapability,
} from '@byok-table/connectors';
import { builtInHttpConnectorIdentity } from '@byok-table/connectors/catalog';
import {
  connectorActionInputBindingSchema,
  connectorIdentifierSchema,
  connectorRunModeSchema,
  connectorVersionSchema,
  entityIdSchema,
} from '@byok-table/domain';
import { parseMasterKey } from '@byok-table/security';
import { eq } from 'drizzle-orm';
import { randomBytes, randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { openSqliteDatabase, type SqliteDatabaseHandle } from './client';
import { listSqliteConnectorColumnIdentities } from './connector-column-identities';
import { createSqliteEncryptedCredential } from './credentials';
import {
  createSqliteWorkspaceConnectorRevocation,
  SqliteConnectorRevokedError,
} from './connector-revocations';
import {
  createSqliteConnectorActionColumn,
  createSqliteHttpEnrichmentColumn,
  createSqliteHttpWaterfallColumn,
  markSqliteCellRunRunning,
  markSqliteCellRunSucceeded,
  queueSqliteEnrichmentCellRun,
  queueSqliteWorkflowEnrichmentCellRuns,
  SqliteEnrichmentValidationError,
} from './enrichments';
import { createSqliteGridRow, writeSqliteGridCell } from './grid';
import { migrateSqliteDatabase } from './migrate';
import { listSqliteCellRunHistory } from './run-evidence';
import {
  cellRuns,
  cells,
  columns,
  connectorColumnPins,
  outboxEvents,
  rows,
} from './schema';
import { createSqliteWorkspaceTable } from './tables';

const userId = '00000000-0000-4000-8000-000000000501';
const workspaceId = '00000000-0000-4000-8000-000000000502';

const previousConnectorActionColumnConfigurationSchema = z
  .strictObject({
    actionId: connectorIdentifierSchema,
    artifactSha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable()
      .default(null),
    connectorId: connectorIdentifierSchema,
    connectorVersion: connectorVersionSchema.default('1.0.0'),
    credentialId: entityIdSchema.nullable(),
    inputBindings: z
      .record(connectorIdentifierSchema, connectorActionInputBindingSchema)
      .refine(
        (bindings) => Object.keys(bindings).length > 0,
        'A connector action needs at least one input binding.'
      )
      .refine(
        (bindings) => Object.keys(bindings).length <= 32,
        'A connector action cannot bind more than 32 inputs.'
      ),
    kind: z.literal('connector_action'),
    outputValueType: z
      .enum(['boolean', 'json', 'number', 'text'])
      .default('json'),
    protocolVersion: z.enum(['1.0', '1.1']),
    publisherKeyIds: z
      .array(z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/))
      .max(32)
      .default([]),
    registrySha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable()
      .default(null),
    runMode: connectorRunModeSchema.default('manual'),
  })
  .superRefine((configuration, context) => {
    if (
      configuration.protocolVersion === '1.0' &&
      Object.values(configuration.inputBindings).some(
        (binding) => binding.kind === 'literal'
      )
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Literal connector bindings require protocol 1.1.',
        path: ['inputBindings'],
      });
    }
    if (
      configuration.artifactSha256 === null &&
      (configuration.registrySha256 !== null ||
        configuration.publisherKeyIds.length > 0)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Registry provenance requires an artifact digest.',
        path: ['artifactSha256'],
      });
    }
  });

describe('SQLite connector enrichment ledger', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;
  let masterKey: ReturnType<typeof parseMasterKey>;

  beforeEach(async () => {
    databasePath = join(
      tmpdir(),
      `byok-grid-enrichment-${randomUUID()}.sqlite`
    );
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    await migrateSqliteDatabase(handle.db);
    await handle.client.executeMultiple(`
      insert into users (id, email, name)
        values ('${userId}', 'enrichment@example.test', 'Enrichment Owner');
      insert into workspaces (id, name, slug)
        values ('${workspaceId}', 'Enrichment Workspace', 'enrichment-workspace');
      insert into workspace_members (workspace_id, user_id, role)
        values ('${workspaceId}', '${userId}', 'owner');
    `);
    masterKey = parseMasterKey(
      'enrichment-test-v1',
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

  it('freezes inputs, deduplicates workflow replay, and honors run modes', async () => {
    const table = await createSqliteWorkspaceTable(handle.db, {
      firstColumnName: 'Domain',
      firstColumnValueType: 'text',
      name: 'Prospects',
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
      value: { type: 'text', value: 'example.com' },
      workspaceId,
    });
    const credential = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'hunter',
      masterKey,
      name: 'Hunter test key',
      secret: { apiKey: 'not-sent-in-this-test' },
      userId,
      workspaceId,
    });
    const column = await createSqliteConnectorActionColumn(handle.db, {
      actionId: 'domain_search',
      connectorId: 'hunter',
      connectorVersion: '1.0.0',
      credentialId: credential.id,
      inputBindings: {
        domain: { columnId: table.firstColumn.id, kind: 'column' },
      },
      name: 'Hunter result',
      outputValueType: 'json',
      protocolVersion: '1.1',
      tableId: table.id,
      userId,
      workspaceId,
    });
    const queueInput: Parameters<
      typeof queueSqliteWorkflowEnrichmentCellRuns
    >[1] = {
      batch: {
        rows: [{ rowId: row.id, tableId: table.id }],
        schemaVersion: 1,
      },
      columnId: column.id,
      mode: 'pending',
      runId: '00000000-0000-4000-8000-000000000511',
      stepId: '00000000-0000-4000-8000-000000000512',
      workspaceId,
    };
    const first = await queueSqliteWorkflowEnrichmentCellRuns(
      handle.db,
      queueInput
    );
    const replay = await queueSqliteWorkflowEnrichmentCellRuns(
      handle.db,
      queueInput
    );
    expect(replay).toEqual(first);
    expect(first).toHaveLength(1);

    const storedRuns = await handle.db.select().from(cellRuns);
    expect(storedRuns).toHaveLength(1);
    expect(storedRuns[0]?.input).toEqual({ domain: 'example.com' });
    expect(JSON.stringify(storedRuns)).not.toContain('not-sent-in-this-test');

    const run = first[0]!;
    expect(await markSqliteCellRunRunning(handle.db, run)).toBe('ready');
    await markSqliteCellRunSucceeded(handle.db, {
      ...run,
      connectorId: 'hunter',
      outcome: 'no_match',
      output: { data: { domain: 'example.com', emails: [] } },
      value: {
        type: 'json',
        value: { data: { domain: 'example.com', emails: [] } },
      },
      verifiedCommunityIdentity: null,
    });
    const [completedCell] = await handle.db
      .select()
      .from(cells)
      .where(eq(cells.id, run.cellId));
    expect(completedCell).toMatchObject({
      status: 'succeeded',
      valueType: 'json',
    });
    const [mutatedRow] = await handle.db
      .select({ version: rows.version })
      .from(rows)
      .where(eq(rows.id, row.id));
    expect(mutatedRow!.version).toBeGreaterThan(1);

    const pendingAfterSuccess = await queueSqliteWorkflowEnrichmentCellRuns(
      handle.db,
      {
        ...queueInput,
        runId: randomUUID(),
        stepId: randomUUID(),
      }
    );
    expect(pendingAfterSuccess).toEqual([]);

    const explicitRerun = await queueSqliteWorkflowEnrichmentCellRuns(
      handle.db,
      {
        ...queueInput,
        mode: 'all',
        runId: randomUUID(),
        stepId: randomUUID(),
      }
    );
    expect(explicitRerun).toHaveLength(1);
    expect(explicitRerun[0]?.runId).not.toBe(run.runId);

    await setSqliteCellRunFailureForTest(explicitRerun[0]!);
    const [failedRun] = await handle.db
      .select({ evidence: cellRuns.evidence })
      .from(cellRuns)
      .where(eq(cellRuns.id, explicitRerun[0]!.runId));
    expect(failedRun?.evidence?.verifiedCommunityIdentity).toEqual({
      artifactSha256: 'a'.repeat(64),
      publisherKeyIds: ['publisher-a'],
      registrySha256: 'b'.repeat(64),
    });
    const history = await listSqliteCellRunHistory(handle.db, {
      columnId: column.id,
      rowId: row.id,
      tableId: table.id,
      userId,
      workspaceId,
    });
    expect(history.runs.map(({ outcome }) => outcome)).toEqual([
      'terminal_failure',
      'no_match',
    ]);
    expect(JSON.stringify(history.runs)).not.toContain('example.com');
    expect(history.runs[0]).toMatchObject({
      errorCode: 'test_failure',
      identity: { pinning: 'legacy_unpinned' },
    });
    await createSqliteWorkspaceConnectorRevocation(handle.db, {
      reason: 'Provider connector disabled during incident response.',
      target: { connectorId: 'hunter', kind: 'connector' },
      userId,
      workspaceId,
    });
    await expect(
      queueSqliteWorkflowEnrichmentCellRuns(handle.db, {
        ...queueInput,
        mode: 'all',
        runId: randomUUID(),
        stepId: randomUUID(),
      })
    ).rejects.toBeInstanceOf(SqliteConnectorRevokedError);
  });

  it('executes new columns through the previous built-in resolver after rollback', async () => {
    const table = await createSqliteWorkspaceTable(handle.db, {
      firstColumnName: 'Domain',
      firstColumnValueType: 'text',
      name: 'Rollback prospects',
      userId,
      workspaceId,
    });
    await expect(
      createSqliteConnectorActionColumn(handle.db, {
        actionId: 'search_changed_contacts',
        allowedHosts: ['api.hubapi.com'],
        connectorId: 'hubspot',
        connectorVersion: '1.2.0',
        credentialId: '00000000-0000-4000-8000-000000000598',
        inputBindings: { after: { kind: 'literal', value: 'cursor' } },
        manifestSha256: 'b'.repeat(64),
        name: 'Unsupported rollback connector',
        outputValueType: 'json',
        protocolVersion: '1.2',
        tableId: table.id,
        userId,
        workspaceId,
      })
    ).rejects.toBeInstanceOf(SqliteEnrichmentValidationError);
    const currentHunter = getBuiltInConnectorManifest('hunter');
    if (!currentHunter)
      throw new Error('The current Hunter manifest is missing.');
    const currentHunterCapability = projectConnectorCapability(currentHunter);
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
      value: { type: 'text', value: 'rollback.example' },
      workspaceId,
    });
    const column = await createSqliteConnectorActionColumn(handle.db, {
      actionId: 'domain_search',
      allowedHosts: ['api.hunter.io'],
      connectorId: 'hunter',
      connectorVersion: currentHunter.version,
      credentialId: null,
      inputBindings: {
        domain: { columnId: table.firstColumn.id, kind: 'column' },
        limit: { kind: 'literal', value: 1 },
      },
      manifestSha256: currentHunterCapability.manifestSha256,
      name: 'Rollback-safe Hunter',
      outputValueType: 'json',
      protocolVersion: currentHunter.protocolVersion,
      tableId: table.id,
      userId,
      workspaceId,
    });
    const [storedColumn] = await handle.db
      .select({ configuration: columns.configuration })
      .from(columns)
      .where(eq(columns.id, column.id));
    const previousConfiguration =
      previousConnectorActionColumnConfigurationSchema.parse(
        storedColumn?.configuration
      );
    expect(storedColumn?.configuration).not.toHaveProperty('allowedHosts');
    expect(storedColumn?.configuration).not.toHaveProperty('manifestSha256');
    expect(previousConfiguration).toMatchObject({
      artifactSha256: null,
      connectorVersion: '1.0.0',
      protocolVersion: '1.1',
      publisherKeyIds: [],
      registrySha256: null,
    });

    const [pin] = await handle.db
      .select()
      .from(connectorColumnPins)
      .where(eq(connectorColumnPins.columnId, column.id));
    expect(pin).toEqual({
      allowedHosts: ['api.hunter.io'],
      artifactSha256: null,
      columnId: column.id,
      connectorVersion: '1.2.0',
      manifestSha256: currentHunterCapability.manifestSha256,
      protocolVersion: '1.2',
      publisherKeyIds: [],
      registrySha256: null,
      tableId: table.id,
      workspaceId,
    });
    await expect(
      listSqliteConnectorColumnIdentities(handle.db, {
        tableId: table.id,
        userId,
        workspaceId,
      })
    ).resolves.toEqual([
      expect.objectContaining({
        columnId: column.id,
        connectorVersion: '1.2.0',
        protocolVersion: '1.2',
      }),
    ]);
    await expect(
      listSqliteConnectorColumnIdentities(handle.db, {
        tableId: table.id,
        userId: '00000000-0000-4000-8000-000000000599',
        workspaceId,
      })
    ).resolves.toEqual([]);

    const currentRun = await queueSqliteEnrichmentCellRun(handle.db, {
      columnId: column.id,
      rowId: row.id,
      tableId: table.id,
      userId,
      workspaceId,
    });
    const [storedCurrentRun] = await handle.db
      .select()
      .from(cellRuns)
      .where(eq(cellRuns.id, currentRun.runId));
    expect(storedCurrentRun).toMatchObject({
      allowedHosts: ['api.hunter.io'],
      connectorVersion: '1.2.0',
      manifestSha256: currentHunterCapability.manifestSha256,
      protocolVersion: '1.2',
    });

    const previousManifest = getBuiltInConnectorManifest(
      previousConfiguration.connectorId,
      previousConfiguration.connectorVersion
    );
    const previousAction = previousManifest?.actions.find(
      (action) => action.id === previousConfiguration.actionId
    );
    expect(previousManifest?.version).toBe('1.0.0');
    expect(previousAction?.hostPolicy).toEqual({
      hosts: ['api.hunter.io'],
      kind: 'fixed',
    });
    if (previousAction?.hostPolicy.kind !== 'fixed') {
      throw new Error('The previous Hunter release must use fixed hosts.');
    }
    let requestedUrl = '';
    const output = await executeBuiltInAction({
      actionId: previousConfiguration.actionId,
      connectorId: previousConfiguration.connectorId,
      connectorVersion: previousConfiguration.connectorVersion,
      context: {
        abortSignal: new AbortController().signal,
        allowedHosts: new Set(previousAction.hostPolicy.hosts),
        fetch: async (url) => {
          requestedUrl = String(url);
          return new Response(
            JSON.stringify({
              data: { domain: 'rollback.example', emails: [] },
              meta: { limit: 10, offset: 0, results: 0 },
            }),
            { headers: { 'content-type': 'application/json' }, status: 200 }
          );
        },
        idempotencyKey: randomUUID(),
        maxResponseBytes: 1_048_576,
      },
      credential: { apiKey: 'rollback-test-key' },
      input: { domain: 'rollback.example' },
    });
    expect(requestedUrl).toContain(
      'https://api.hunter.io/v2/domain-search?domain=rollback.example'
    );
    expect(output).toMatchObject({
      data: { domain: 'rollback.example', emails: [] },
    });
  });

  it('freezes authoritative HTTP identity and guarded plans without secrets', async () => {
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

    const attemptedIdentityOverride = {
      connectorVersion: '0.0.0',
      manifestSha256: null,
      protocolVersion: '1.0',
    } as const;
    const http = await createSqliteHttpEnrichmentColumn(handle.db, {
      ...attemptedIdentityOverride,
      baseUrl: 'https://api.example.test/company',
      credentialId: null,
      inputColumnId: table.firstColumn.id,
      name: 'HTTP company',
      queryParameter: 'domain',
      tableId: table.id,
      userId,
      workspaceId,
    });
    const httpRun = await queueSqliteEnrichmentCellRun(handle.db, {
      columnId: http.id,
      rowId: row.id,
      tableId: table.id,
      userId,
      workspaceId,
    });

    const waterfall = await createSqliteHttpWaterfallColumn(handle.db, {
      inputColumnId: table.firstColumn.id,
      name: 'Company waterfall',
      providers: [
        {
          baseUrl: 'https://primary.example.test/search',
          credentialId: null,
          name: 'Primary',
          queryParameter: 'domain',
          resultPath: 'body.company',
        },
        {
          baseUrl: 'https://fallback.example.test/lookup',
          credentialId: null,
          name: 'Fallback',
          queryParameter: 'q',
          resultPath: 'body.result',
        },
      ],
      tableId: table.id,
      userId,
      workspaceId,
    });
    const waterfallRun = await queueSqliteEnrichmentCellRun(handle.db, {
      columnId: waterfall.id,
      rowId: row.id,
      tableId: table.id,
      userId,
      workspaceId,
    });

    const storedRuns = await handle.db.select().from(cellRuns);
    const storedHttpRun = storedRuns.find((run) => run.id === httpRun.runId);
    expect(storedHttpRun).toMatchObject({
      actionId: 'request',
      allowedHosts: ['api.example.test'],
      ...builtInHttpConnectorIdentity,
      credentialId: null,
      input: {
        method: 'GET',
        url: 'https://api.example.test/company?domain=acme.example',
      },
    });
    expect(storedHttpRun?.manifestSha256).not.toBeNull();
    expect(
      storedRuns.find((run) => run.id === waterfallRun.runId)
    ).toMatchObject({
      actionId: 'execute',
      allowedHosts: ['primary.example.test', 'fallback.example.test'],
      connectorId: 'http_waterfall',
      credentialId: null,
      input: {
        kind: 'http_waterfall',
        providers: [
          {
            name: 'Primary',
            resultPath: 'body.company',
            url: 'https://primary.example.test/search?domain=acme.example',
          },
          {
            name: 'Fallback',
            resultPath: 'body.result',
            url: 'https://fallback.example.test/lookup?q=acme.example',
          },
        ],
        version: 1,
      },
    });
    expect(await handle.db.select().from(outboxEvents)).toHaveLength(2);
    await expect(
      createSqliteHttpEnrichmentColumn(handle.db, {
        baseUrl: 'http://unsafe.example.test',
        credentialId: null,
        inputColumnId: table.firstColumn.id,
        name: 'Unsafe',
        queryParameter: 'q',
        tableId: table.id,
        userId,
        workspaceId,
      })
    ).rejects.toBeInstanceOf(SqliteEnrichmentValidationError);
  });

  async function setSqliteCellRunFailureForTest(
    run: Awaited<
      ReturnType<typeof queueSqliteWorkflowEnrichmentCellRuns>
    >[number]
  ) {
    expect(await markSqliteCellRunRunning(handle.db, run)).toBe('ready');
    const { setSqliteCellRunFailure } = await import('./enrichments');
    await setSqliteCellRunFailure(handle.db, {
      ...run,
      errorCode: 'test_failure',
      errorMessage: 'Reset target state for the revocation assertion.',
      outcome: 'terminal_failure',
      retrying: false,
      verifiedCommunityIdentity: {
        artifactSha256: 'a'.repeat(64),
        publisherKeyIds: ['publisher-a'],
        registrySha256: 'b'.repeat(64),
      },
    });
  }
});
