import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getConnectorManifest,
  loadSandboxConnectorRegistry,
  projectConnectorCapability,
} from '@byok-table/connectors';
import {
  connectorActionColumnConfigurationSchema,
  formulaColumnConfigurationSchema,
  templateBundleSchema,
  workflowDefinitionRequestSchema,
  workflowGraphSchema,
} from '@byok-table/domain';
import { parseMasterKey } from '@byok-table/security';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openSqliteDatabase, type SqliteDatabaseHandle } from './client';
import {
  createSqliteEncryptedCredential,
  revokeSqliteCredential,
} from './credentials';
import { createSqliteConnectorActionColumn } from './enrichments';
import { migrateSqliteDatabase } from './migrate';
import {
  cells,
  columns,
  credentials,
  dataTables,
  rows,
  savedGridViews,
  templateInstallations,
  workflowVersions,
  workflows,
  workspaceMembers,
  workspaces,
  users,
} from './schema';
import {
  applySqliteTemplateImport,
  exportSqliteTemplateBundle,
  previewSqliteTemplateImport,
  SqliteTemplateAccessError,
  SqliteTemplateConflictError,
  SqliteTemplateValidationError,
} from './templates';
import { createSqliteWebhookDestination } from './webhooks';
import { publishSqliteWorkflow } from './workflows';

const ownerId = '84000000-0000-4000-8000-000000009001';
const neighborId = '84000000-0000-4000-8000-000000009002';
const workspaceId = '84000000-0000-4000-8000-000000009011';
const neighborWorkspaceId = '84000000-0000-4000-8000-000000009012';
const secretSentinel = 'TEMPLATE_SECRET_SENTINEL_84';
const originalConnectorRegistryPath =
  process.env.BYOK_GRID_CONNECTOR_REGISTRY_PATH;
const originalAllowUnsignedConnectorRegistry =
  process.env.BYOK_GRID_ALLOW_UNSIGNED_CONNECTOR_REGISTRY;
const originalTableConnectorRegistryPath =
  process.env.BYOK_TABLE_CONNECTOR_REGISTRY_PATH;
const originalTableAllowUnsignedConnectorRegistry =
  process.env.BYOK_TABLE_ALLOW_UNSIGNED_CONNECTOR_REGISTRY;

const fixture = JSON.parse(
  readFileSync(
    new URL(
      '../../../../examples/templates/byok-gtm/template.json',
      import.meta.url
    ),
    'utf8'
  )
) as {
  id: string;
  requirements: { connectors: Array<{ connectorId: string; id: string }> };
  tables: Array<{
    columns: Array<{ id: string }>;
    id: string;
    rows?: { values: Array<{ id: string }> };
  }>;
  views: Array<{ id: string }>;
  workflows: Array<{ id: string }>;
};

function requirementId(connectorId: string): string {
  const requirement = fixture.requirements.connectors.find(
    (candidate) => candidate.connectorId === connectorId
  );
  if (!requirement)
    throw new Error(`Missing ${connectorId} fixture requirement.`);
  return requirement.id;
}

describe('SQLite template import and export', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;
  let masterKey: ReturnType<typeof parseMasterKey>;
  let hunterCredentialId: string;
  let openAICredentialId: string;

  beforeEach(async () => {
    databasePath = join(tmpdir(), `byok-grid-templates-${randomUUID()}.sqlite`);
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    await migrateSqliteDatabase(handle.db);
    await handle.db.insert(users).values([
      { email: 'template-owner@example.test', id: ownerId, name: 'Owner' },
      {
        email: 'template-neighbor@example.test',
        id: neighborId,
        name: 'Neighbor',
      },
    ]);
    await handle.db.insert(workspaces).values([
      { id: workspaceId, name: 'Templates', slug: 'templates' },
      {
        id: neighborWorkspaceId,
        name: 'Neighbor',
        slug: 'template-neighbor',
      },
    ]);
    await handle.db.insert(workspaceMembers).values([
      { role: 'owner', userId: ownerId, workspaceId },
      {
        role: 'owner',
        userId: neighborId,
        workspaceId: neighborWorkspaceId,
      },
    ]);
    masterKey = parseMasterKey(
      'template-test-v1',
      randomBytes(32).toString('base64')
    );
    hunterCredentialId = (
      await createSqliteEncryptedCredential(handle.db, {
        connectorId: 'hunter',
        masterKey,
        name: 'Hunter',
        secret: { apiKey: secretSentinel },
        userId: ownerId,
        workspaceId,
      })
    ).id;
    openAICredentialId = (
      await createSqliteEncryptedCredential(handle.db, {
        connectorId: 'openai',
        masterKey,
        name: 'OpenAI',
        secret: { apiKey: secretSentinel },
        userId: ownerId,
        workspaceId,
      })
    ).id;
  });

  afterEach(() => {
    masterKey.value.fill(0);
    handle.close();
    for (const suffix of ['', '-shm', '-wal', '-registry.json']) {
      rmSync(`${databasePath}${suffix}`, { force: true });
    }
    if (originalConnectorRegistryPath === undefined) {
      delete process.env.BYOK_GRID_CONNECTOR_REGISTRY_PATH;
    } else {
      process.env.BYOK_GRID_CONNECTOR_REGISTRY_PATH =
        originalConnectorRegistryPath;
    }
    if (originalAllowUnsignedConnectorRegistry === undefined) {
      delete process.env.BYOK_GRID_ALLOW_UNSIGNED_CONNECTOR_REGISTRY;
    } else {
      process.env.BYOK_GRID_ALLOW_UNSIGNED_CONNECTOR_REGISTRY =
        originalAllowUnsignedConnectorRegistry;
    }
    if (originalTableConnectorRegistryPath === undefined) {
      delete process.env.BYOK_TABLE_CONNECTOR_REGISTRY_PATH;
    } else {
      process.env.BYOK_TABLE_CONNECTOR_REGISTRY_PATH =
        originalTableConnectorRegistryPath;
    }
    if (originalTableAllowUnsignedConnectorRegistry === undefined) {
      delete process.env.BYOK_TABLE_ALLOW_UNSIGNED_CONNECTOR_REGISTRY;
    } else {
      process.env.BYOK_TABLE_ALLOW_UNSIGNED_CONNECTOR_REGISTRY =
        originalTableAllowUnsignedConnectorRegistry;
    }
  });

  function selections() {
    return {
      [requirementId('hunter')]: hunterCredentialId,
      [requirementId('openai')]: openAICredentialId,
    };
  }

  it.each([
    ['empty', () => ({ edges: [], nodes: [], schemaVersion: 1 as const })],
    [
      'incomplete',
      () => ({
        edges: [],
        nodes: [
          {
            configuration: {
              filterTree: { children: [], combinator: 'and' as const },
            },
            id: randomUUID(),
            kind: 'logic.filter' as const,
            name: 'Filter Qualification normalized = MATCH',
            position: { x: 0, y: 0 },
          },
        ],
        schemaVersion: 1 as const,
      }),
    ],
  ])('round-trips an %s workflow draft', async (_label, createGraph) => {
    const tableId = randomUUID();
    const columnId = randomUUID();
    const workflowId = randomUUID();
    const graph =
      workflowDefinitionRequestSchema.shape.graph.parse(createGraph());
    await handle.db.insert(dataTables).values({
      id: tableId,
      name: 'Draft table',
      workspaceId,
    });
    await handle.db.insert(columns).values({
      id: columnId,
      kind: 'input',
      name: 'Name',
      position: 'a0',
      tableId,
      valueType: 'text',
      workspaceId,
    });
    await handle.db.insert(workflows).values({
      createdByUserId: ownerId,
      draftDigest: '0'.repeat(64),
      draftGraph: graph,
      id: workflowId,
      name: 'BYOK GTM company qualification',
      workspaceId,
    });

    const exported = await exportSqliteTemplateBundle(handle.db, {
      description: 'Portable incomplete draft',
      name: 'Portable incomplete draft',
      tableIds: [tableId],
      userId: ownerId,
      workflowIds: [workflowId],
      workspaceId,
    });
    expect(
      workflowGraphSchema.safeParse(exported.workflows[0]!.graph).success
    ).toBe(false);
    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle: exported,
      credentialSelections: {},
      userId: neighborId,
      workspaceId: neighborWorkspaceId,
    });
    const imported = await applySqliteTemplateImport(handle.db, {
      bundle: exported,
      credentialSelections: {},
      digest: preview.digest,
      userId: neighborId,
      workspaceId: neighborWorkspaceId,
    });

    expect(imported.flow).toEqual({
      matched: null,
      rejected: null,
      source: imported.tables[0],
    });
    expect(imported.workflow.draftGraph.nodes.map((node) => node.kind)).toEqual(
      graph.nodes.map((node) => node.kind)
    );
  });

  it('round-trips configured disconnected nodes and rejects publishing the draft', async () => {
    const ownerPreview = await previewSqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      userId: ownerId,
      workspaceId,
    });
    const installed = await applySqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      digest: ownerPreview.digest,
      userId: ownerId,
      workspaceId,
    });
    const signingCredential = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'webhook',
      masterKey,
      name: 'Webhook signing',
      secret: { secret: 'a'.repeat(43) },
      userId: ownerId,
      workspaceId,
    });
    const webhook = await createSqliteWebhookDestination(handle.db, {
      name: 'Draft webhook',
      signingCredentialId: signingCredential.id,
      tableId: installed.flow.source.id,
      url: 'https://hooks.example.com/draft',
      userId: ownerId,
      workspaceId,
    });
    const graph = workflowDefinitionRequestSchema.shape.graph.parse(
      installed.workflow.draftGraph
    );
    const configuredNodes = graph.nodes.filter((node) =>
      [
        'action.enrich_column',
        'logic.filter',
        'destination.write_table',
      ].includes(node.kind)
    );
    graph.edges = [];
    graph.nodes = [
      ...configuredNodes,
      {
        configuration: { destinationId: webhook.id },
        id: randomUUID(),
        kind: 'destination.send_webhook',
        name: 'Write GTM Rejected Companies',
        position: { x: 600, y: 0 },
      },
    ];
    await handle.db
      .update(workflows)
      .set({ draftGraph: graph })
      .where(eq(workflows.id, installed.workflow.id));

    const exported = await exportSqliteTemplateBundle(handle.db, {
      description: 'Portable configured incomplete draft',
      name: 'Portable configured incomplete draft',
      tableIds: installed.tables.map((table) => table.id),
      userId: ownerId,
      workflowIds: [installed.workflow.id],
      workspaceId,
    });
    const neighborCredentials = new Map(
      await Promise.all(
        ['hunter', 'openai'].map(
          async (connectorId) =>
            [
              connectorId,
              (
                await createSqliteEncryptedCredential(handle.db, {
                  connectorId,
                  masterKey,
                  name: `Neighbor ${connectorId}`,
                  secret: { apiKey: 'neighbor' },
                  userId: neighborId,
                  workspaceId: neighborWorkspaceId,
                })
              ).id,
            ] as const
        )
      )
    );
    const credentialSelections = Object.fromEntries(
      exported.requirements.connectors.map((requirement) => [
        requirement.id,
        neighborCredentials.get(requirement.connectorId) ?? null,
      ])
    );
    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle: exported,
      credentialSelections,
      userId: neighborId,
      workspaceId: neighborWorkspaceId,
    });
    const imported = await applySqliteTemplateImport(handle.db, {
      bundle: exported,
      credentialSelections,
      digest: preview.digest,
      userId: neighborId,
      workspaceId: neighborWorkspaceId,
    });

    expect(exported.requirements.optionalDestinations).toHaveLength(1);
    expect(preview.ready).toBe(true);
    expect(imported.workflow.draftGraph.nodes.map((node) => node.kind)).toEqual(
      graph.nodes.map((node) => node.kind)
    );
    expect(
      workflowGraphSchema.safeParse(imported.workflow.draftGraph).success
    ).toBe(false);
    await expect(
      publishSqliteWorkflow(handle.db, {
        expectedRevision: imported.workflow.draftRevision,
        userId: neighborId,
        workflowId: imported.workflow.id,
        workspaceId: neighborWorkspaceId,
      })
    ).rejects.toThrow(/trigger|input|reachable/i);
  });

  it('previews without writes and binds the digest to workspace and credential selections', async () => {
    const before = await handle.db.select().from(dataTables);
    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      userId: ownerId,
      workspaceId,
    });
    const changedSelection = await previewSqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: {
        ...selections(),
        [requirementId('openai')]: null,
      },
      userId: ownerId,
      workspaceId,
    });

    expect(preview.ready).toBe(true);
    expect(preview.resources).toEqual({
      columns: 16,
      rows: 4,
      tables: 3,
      views: 1,
      workflows: 1,
    });
    expect(preview.requirements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          choices: [{ id: hunterCredentialId, name: 'Hunter' }],
          connectorId: 'hunter',
          selectedCredentialId: hunterCredentialId,
        }),
      ])
    );
    expect(changedSelection.ready).toBe(false);
    expect(changedSelection.digest).not.toBe(preview.digest);
    await expect(
      applySqliteTemplateImport(handle.db, {
        bundle: fixture,
        credentialSelections: {
          ...selections(),
          [requirementId('openai')]: null,
        },
        digest: preview.digest,
        userId: ownerId,
        workspaceId,
      })
    ).rejects.toThrow(/preview no longer matches/i);
    expect(await handle.db.select().from(dataTables)).toEqual(before);
  });

  it('rejects invalid action bindings and unreviewed connector text literals', async () => {
    const invalid = structuredClone(templateBundleSchema.parse(fixture));
    const invalidOpenAi = invalid.tables
      .flatMap((table) => table.columns)
      .find(
        (column) =>
          column.kind === 'connector' && column.name === 'AI qualification'
      );
    if (invalidOpenAi?.kind !== 'connector') {
      throw new Error('The OpenAI fixture column is missing.');
    }
    invalidOpenAi.inputBindings.max_output_tokens = {
      kind: 'literal',
      value: '32',
    };
    await expect(
      previewSqliteTemplateImport(handle.db, {
        bundle: invalid,
        credentialSelections: selections(),
        userId: ownerId,
        workspaceId,
      })
    ).rejects.toThrow(/reviewed template allowlist/i);

    const literalBundle = structuredClone(templateBundleSchema.parse(fixture));
    const sourceTable = literalBundle.tables.find(
      (table) => table.name === 'GTM Sample Companies'
    );
    const openAi = sourceTable?.columns.find(
      (column) =>
        column.kind === 'connector' && column.name === 'AI qualification'
    );
    if (!sourceTable || openAi?.kind !== 'connector') {
      throw new Error('The OpenAI fixture column is missing.');
    }
    openAi.inputBindings.instructions = {
      kind: 'literal',
      value: sourceTable.id,
    };
    await expect(
      previewSqliteTemplateImport(handle.db, {
        bundle: literalBundle,
        credentialSelections: selections(),
        userId: ownerId,
        workspaceId,
      })
    ).rejects.toThrow(/reviewed template allowlist/i);

    for (const key of [
      'private.person@example.com',
      'Bearer secret-token',
      'authorization',
      'https://127.0.0.1/private',
    ]) {
      const nestedKeyBundle = structuredClone(fixture) as typeof literalBundle;
      const nestedKeyColumn = nestedKeyBundle.tables
        .flatMap((table) => table.columns)
        .find((column) => column.kind === 'connector');
      if (nestedKeyColumn?.kind !== 'connector') {
        throw new Error('The connector fixture column is missing.');
      }
      nestedKeyColumn.inputBindings.limit = {
        kind: 'literal',
        value: { metadata: { [key]: true } },
      };
      await expect(
        previewSqliteTemplateImport(handle.db, {
          bundle: nestedKeyBundle,
          credentialSelections: selections(),
          userId: ownerId,
          workspaceId,
        })
      ).rejects.toThrow(/reviewed template allowlist/i);
    }
  });

  it('rejects case-insensitive duplicate saved-view names during preview', async () => {
    const duplicate = structuredClone(templateBundleSchema.parse(fixture));
    duplicate.views.push({
      ...duplicate.views[0]!,
      id: randomUUID(),
      name: duplicate.views[0]!.name.toUpperCase(),
    });

    await expect(
      previewSqliteTemplateImport(handle.db, {
        bundle: duplicate,
        credentialSelections: selections(),
        userId: ownerId,
        workspaceId,
      })
    ).rejects.toThrow(
      /saved-view names must be unique within each table ignoring case/i
    );
  });

  it('atomically rewrites every bundle ID and leaves the workflow as an unpublished draft', async () => {
    const neighborTableId = '84000000-0000-4000-8000-000000009099';
    await handle.client.execute({
      args: [neighborTableId, neighborWorkspaceId, 'Neighbor source'],
      sql: 'insert into data_tables (id, workspace_id, name) values (?, ?, ?)',
    });
    await handle.client.execute({
      args: [
        '84000000-0000-4000-8000-000000009098',
        neighborWorkspaceId,
        neighborTableId,
        'Company name',
        'a0',
      ],
      sql: "insert into columns (id, workspace_id, table_id, name, kind, value_type, position, configuration) values (?, ?, ?, ?, 'input', 'text', ?, '{}')",
    });
    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      userId: ownerId,
      workspaceId,
    });
    const result = await applySqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      digest: preview.digest,
      userId: ownerId,
      workspaceId,
    });

    expect(result.workflow).toMatchObject({
      publishedVersion: null,
      state: 'draft',
    });
    expect(result.flow.source.name).toBe('GTM Sample Companies');
    expect(result.flow.matched?.name).toBe('GTM Matched Companies');
    expect(result.flow.rejected?.name).toBe('GTM Rejected Companies');
    const parsedFixture = templateBundleSchema.parse(fixture);
    expect(result.tables.map((table) => table.name)).toEqual(
      parsedFixture.tables.map((table) => table.name)
    );
    expect(result.columns.map((column) => column.name)).toEqual(
      parsedFixture.tables.flatMap((table) =>
        table.columns.map((column) => column.name)
      )
    );
    expect(
      result.columns.some(
        (column) => column.id === '84000000-0000-4000-8000-000000009098'
      )
    ).toBe(false);
    await revokeSqliteCredential(handle.db, {
      credentialId: hunterCredentialId,
      userId: ownerId,
      workspaceId,
    });
    await handle.db
      .delete(credentials)
      .where(eq(credentials.id, openAICredentialId));
    await handle.client.execute('pragma query_only = on');
    const replayed = await applySqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      digest: preview.digest,
      userId: ownerId,
      workspaceId,
    });
    expect(replayed).toEqual(result);
    const [installation] = await handle.db.select().from(templateInstallations);
    expect(installation?.requestFingerprint).toMatch(/^[0-9a-f]{64}$/u);
    expect(installation?.requestFingerprint).not.toBe(
      installation?.requestDigest
    );
    await handle.client.execute('pragma query_only = off');

    const alternateHunter = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'hunter',
      masterKey,
      name: 'Alternate Hunter',
      secret: { apiKey: 'alternate-hunter' },
      userId: ownerId,
      workspaceId,
    });
    const alternateOpenAi = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'openai',
      masterKey,
      name: 'Alternate OpenAI',
      secret: { apiKey: 'alternate-openai' },
      userId: ownerId,
      workspaceId,
    });
    await handle.client.execute('pragma query_only = on');
    await expect(
      applySqliteTemplateImport(handle.db, {
        bundle: fixture,
        credentialSelections: {
          [requirementId('hunter')]: alternateHunter.id,
          [requirementId('openai')]: alternateOpenAi.id,
        },
        digest: preview.digest,
        userId: ownerId,
        workspaceId,
      })
    ).rejects.toBeInstanceOf(SqliteTemplateConflictError);
    await handle.client.execute('pragma query_only = off');

    const changedBundle = structuredClone(templateBundleSchema.parse(fixture));
    changedBundle.description = 'A different request for the same template ID.';
    await handle.client.execute('pragma query_only = on');
    await expect(
      applySqliteTemplateImport(handle.db, {
        bundle: changedBundle,
        credentialSelections: selections(),
        digest: preview.digest,
        userId: ownerId,
        workspaceId,
      })
    ).rejects.toBeInstanceOf(SqliteTemplateConflictError);
    await handle.client.execute('pragma query_only = off');
    expect(
      await handle.db
        .select()
        .from(dataTables)
        .where(eq(dataTables.workspaceId, workspaceId))
    ).toHaveLength(3);
    const storedRows = await handle.db
      .select()
      .from(rows)
      .where(eq(rows.workspaceId, workspaceId));
    expect(storedRows).toHaveLength(4);
    expect(await handle.db.select().from(workflowVersions)).toHaveLength(0);

    const storedColumns = await handle.db
      .select()
      .from(columns)
      .where(eq(columns.workspaceId, workspaceId));
    const stored = JSON.stringify({
      columns: storedColumns,
      graph: result.workflow.draftGraph,
    });
    for (const id of [
      fixture.id,
      ...fixture.tables.flatMap((table) => [
        table.id,
        ...table.columns.map((column) => column.id),
        ...(table.rows?.values.map((row) => row.id) ?? []),
      ]),
      ...fixture.views.map((view) => view.id),
      ...fixture.workflows.map((workflow) => workflow.id),
    ]) {
      expect(stored).not.toContain(id);
    }
  });

  it('replays after connector removal, version drift, and credential revocation without writing', async () => {
    const registryPath = fileURLToPath(
      new URL(
        '../../../../examples/connectors/reference/registry.json',
        import.meta.url
      )
    );
    process.env.BYOK_GRID_CONNECTOR_REGISTRY_PATH = registryPath;
    process.env.BYOK_GRID_ALLOW_UNSIGNED_CONNECTOR_REGISTRY = 'true';
    delete process.env.BYOK_TABLE_CONNECTOR_REGISTRY_PATH;
    delete process.env.BYOK_TABLE_ALLOW_UNSIGNED_CONNECTOR_REGISTRY;
    const sandboxConnector = loadSandboxConnectorRegistry()[0];
    if (!sandboxConnector) throw new Error('Sandbox connector unavailable.');

    const bundle = structuredClone(templateBundleSchema.parse(fixture));
    const requirementId = randomUUID();
    const capability = projectConnectorCapability(sandboxConnector.manifest);
    bundle.requirements.connectors.push({
      actionId: sandboxConnector.manifest.actions[0]!.id,
      connectorId: sandboxConnector.manifest.id,
      connectorVersion: sandboxConnector.manifest.version,
      credentialRequired: sandboxConnector.manifest.credentialRequired,
      id: requirementId,
      manifestSha256: capability.manifestSha256,
      protocolVersion: sandboxConnector.manifest.protocolVersion,
    });
    const sourceTable = bundle.tables[0];
    const domainColumn = sourceTable?.columns.find(
      (column) => column.kind === 'input' && column.name === 'Domain'
    );
    if (!sourceTable || !domainColumn) {
      throw new Error('Template source domain column unavailable.');
    }
    sourceTable.columns.push({
      id: randomUUID(),
      inputBindings: {
        value: { columnId: domainColumn.id, kind: 'column' },
      },
      kind: 'connector',
      name: 'Registry drift check',
      outputValueType: 'text',
      requirementId,
      runMode: 'manual',
    });

    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle,
      credentialSelections: selections(),
      userId: ownerId,
      workspaceId,
    });
    const result = await applySqliteTemplateImport(handle.db, {
      bundle,
      credentialSelections: selections(),
      digest: preview.digest,
      userId: ownerId,
      workspaceId,
    });

    const driftRegistry = JSON.parse(readFileSync(registryPath, 'utf8')) as {
      connectors: Array<{
        artifact: { path: string };
        manifest: { version: string };
      }>;
    };
    driftRegistry.connectors[0]!.artifact.path = fileURLToPath(
      new URL(
        '../../../../examples/connectors/reference/reference.wat',
        import.meta.url
      )
    );
    driftRegistry.connectors[0]!.manifest.version = '1.0.1';
    const driftRegistryPath = `${databasePath}-registry.json`;
    writeFileSync(driftRegistryPath, JSON.stringify(driftRegistry));
    await revokeSqliteCredential(handle.db, {
      credentialId: hunterCredentialId,
      userId: ownerId,
      workspaceId,
    });
    await handle.db
      .delete(credentials)
      .where(eq(credentials.id, openAICredentialId));

    await handle.client.execute('pragma query_only = on');
    delete process.env.BYOK_GRID_CONNECTOR_REGISTRY_PATH;
    delete process.env.BYOK_TABLE_CONNECTOR_REGISTRY_PATH;
    await expect(
      applySqliteTemplateImport(handle.db, {
        bundle,
        credentialSelections: selections(),
        digest: preview.digest,
        userId: ownerId,
        workspaceId,
      })
    ).resolves.toEqual(result);
    process.env.BYOK_GRID_CONNECTOR_REGISTRY_PATH = driftRegistryPath;
    delete process.env.BYOK_TABLE_CONNECTOR_REGISTRY_PATH;
    await expect(
      applySqliteTemplateImport(handle.db, {
        bundle,
        credentialSelections: selections(),
        digest: preview.digest,
        userId: ownerId,
        workspaceId,
      })
    ).resolves.toEqual(result);
    expect(await handle.db.select().from(templateInstallations)).toHaveLength(
      1
    );
    await handle.client.execute('pragma query_only = off');
  });

  it('returns unresolved connector identity mismatches without writing', async () => {
    const mismatched = structuredClone(templateBundleSchema.parse(fixture));
    mismatched.requirements.connectors[0]!.manifestSha256 = '0'.repeat(64);
    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle: mismatched,
      credentialSelections: selections(),
      userId: ownerId,
      workspaceId,
    });

    expect(preview.ready).toBe(false);
    expect(preview.unresolvedRequirements.join(' ')).toMatch(/identity/i);
    await expect(
      applySqliteTemplateImport(handle.db, {
        bundle: mismatched,
        credentialSelections: selections(),
        digest: preview.digest,
        userId: ownerId,
        workspaceId,
      })
    ).rejects.toThrow(/identity/i);
    expect(
      await handle.db
        .select()
        .from(dataTables)
        .where(eq(dataTables.workspaceId, workspaceId))
    ).toHaveLength(0);
  });

  it('rolls back all resources when the final workflow insert fails', async () => {
    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      userId: ownerId,
      workspaceId,
    });
    await handle.client.execute(`
      create trigger fail_template_workflow before insert on workflows
      begin select raise(abort, 'forced template rollback'); end
    `);

    await expect(
      applySqliteTemplateImport(handle.db, {
        bundle: fixture,
        credentialSelections: selections(),
        digest: preview.digest,
        userId: ownerId,
        workspaceId,
      })
    ).rejects.toThrow();
    expect(
      await handle.db
        .select()
        .from(dataTables)
        .where(eq(dataTables.workspaceId, workspaceId))
    ).toHaveLength(0);
    expect(
      await handle.db
        .select()
        .from(workflows)
        .where(eq(workflows.workspaceId, workspaceId))
    ).toHaveLength(0);
  });

  it('rejects credentials from another workspace, connector, or revoked state', async () => {
    const wrongConnectorSelections = {
      ...selections(),
      [requirementId('hunter')]: openAICredentialId,
    };
    const wrongConnectorPreview = await previewSqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: wrongConnectorSelections,
      userId: ownerId,
      workspaceId,
    });
    expect(wrongConnectorPreview.ready).toBe(false);
    await expect(
      applySqliteTemplateImport(handle.db, {
        bundle: fixture,
        credentialSelections: wrongConnectorSelections,
        digest: wrongConnectorPreview.digest,
        userId: ownerId,
        workspaceId,
      })
    ).rejects.toBeInstanceOf(SqliteTemplateAccessError);

    const neighborCredential = await createSqliteEncryptedCredential(
      handle.db,
      {
        connectorId: 'hunter',
        masterKey,
        name: 'Neighbor Hunter',
        secret: { apiKey: 'neighbor' },
        userId: neighborId,
        workspaceId: neighborWorkspaceId,
      }
    );
    const crossWorkspaceSelections = {
      ...selections(),
      [requirementId('hunter')]: neighborCredential.id,
    };
    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: crossWorkspaceSelections,
      userId: ownerId,
      workspaceId,
    });
    await expect(
      applySqliteTemplateImport(handle.db, {
        bundle: fixture,
        credentialSelections: crossWorkspaceSelections,
        digest: preview.digest,
        userId: ownerId,
        workspaceId,
      })
    ).rejects.toBeInstanceOf(SqliteTemplateAccessError);

    await revokeSqliteCredential(handle.db, {
      credentialId: hunterCredentialId,
      userId: ownerId,
      workspaceId,
    });
    const revokedPreview = await previewSqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      userId: ownerId,
      workspaceId,
    });
    expect(revokedPreview.ready).toBe(false);
    await expect(
      applySqliteTemplateImport(handle.db, {
        bundle: fixture,
        credentialSelections: selections(),
        digest: revokedPreview.digest,
        userId: ownerId,
        workspaceId,
      })
    ).rejects.toBeInstanceOf(SqliteTemplateAccessError);
    expect(
      await handle.db
        .select()
        .from(dataTables)
        .where(eq(dataTables.workspaceId, workspaceId))
    ).toHaveLength(0);
  });

  it('rejects unreviewed connector and formula literals during export', async () => {
    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      userId: ownerId,
      workspaceId,
    });
    const installed = await applySqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      digest: preview.digest,
      userId: ownerId,
      workspaceId,
    });
    const exportInput = {
      description: 'Literal sentinel export',
      name: 'Literal sentinel export',
      tableIds: installed.tables.map((table) => table.id),
      userId: ownerId,
      workflowIds: [installed.workflow.id],
      workspaceId,
    };
    const [connector] = await handle.db
      .select({ configuration: columns.configuration, id: columns.id })
      .from(columns)
      .where(
        and(
          eq(columns.workspaceId, workspaceId),
          eq(columns.name, 'AI qualification'),
          eq(columns.kind, 'connector')
        )
      )
      .limit(1);
    if (!connector) throw new Error('The connector column is missing.');
    const connectorConfiguration =
      connectorActionColumnConfigurationSchema.parse(connector.configuration);
    for (const key of [
      'private.person@example.com',
      'Bearer secret-token',
      'authorization',
      'https://127.0.0.1/private',
    ]) {
      await handle.db
        .update(columns)
        .set({
          configuration: {
            ...connectorConfiguration,
            inputBindings: {
              ...connectorConfiguration.inputBindings,
              instructions: {
                kind: 'literal',
                value: { metadata: { [key]: true } },
              },
            },
          },
        })
        .where(
          and(
            eq(columns.id, connector.id),
            eq(columns.workspaceId, workspaceId)
          )
        );
      await expect(
        exportSqliteTemplateBundle(handle.db, exportInput)
      ).rejects.toThrow(/reviewed template allowlist/i);
    }

    await handle.db
      .update(columns)
      .set({ configuration: connectorConfiguration })
      .where(
        and(eq(columns.id, connector.id), eq(columns.workspaceId, workspaceId))
      );
    const [formula] = await handle.db
      .select({ configuration: columns.configuration, id: columns.id })
      .from(columns)
      .where(
        and(
          eq(columns.workspaceId, workspaceId),
          eq(columns.name, 'Qualification prompt')
        )
      )
      .limit(1);
    if (!formula) throw new Error('The formula column is missing.');
    const formulaConfiguration = formulaColumnConfigurationSchema.parse(
      formula.configuration
    );
    if (formulaConfiguration.expression.type !== 'call') {
      throw new Error('The prompt formula is not a call.');
    }
    await handle.db
      .update(columns)
      .set({
        configuration: {
          ...formulaConfiguration,
          expression: {
            ...formulaConfiguration.expression,
            args: [
              {
                type: 'literal',
                value: { type: 'text', value: 'Bearer secret-token' },
              },
              ...formulaConfiguration.expression.args.slice(1),
            ],
          },
        },
      })
      .where(
        and(eq(columns.id, formula.id), eq(columns.workspaceId, workspaceId))
      );
    await expect(
      exportSqliteTemplateBundle(handle.db, exportInput)
    ).rejects.toThrow(/reviewed template allowlist/i);
  });

  it('rejects saved-view and workflow graph sentinels during export', async () => {
    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      userId: ownerId,
      workspaceId,
    });
    const installed = await applySqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      digest: preview.digest,
      userId: ownerId,
      workspaceId,
    });
    const exportInput = {
      description: 'Graph sentinel export',
      name: 'Graph sentinel export',
      tableIds: installed.tables.map((table) => table.id),
      userId: ownerId,
      workflowIds: [installed.workflow.id],
      workspaceId,
    };
    const [view] = await handle.db
      .select()
      .from(savedGridViews)
      .where(eq(savedGridViews.workspaceId, workspaceId))
      .limit(1);
    const companyColumn = installed.columns.find(
      (column) =>
        column.tableId === installed.flow.source.id && column.name === 'Company'
    );
    if (!view || !companyColumn) {
      throw new Error('The installed template view is incomplete.');
    }
    await handle.db
      .update(savedGridViews)
      .set({
        filters: {
          children: [
            {
              columnId: companyColumn.id,
              operator: 'text_equals',
              value: 'private.person@example.com',
            },
          ],
          combinator: 'and',
        },
      })
      .where(eq(savedGridViews.id, view.id));
    await expect(
      exportSqliteTemplateBundle(handle.db, exportInput)
    ).rejects.toThrow(/reviewed template allowlist/i);
    await handle.db
      .update(savedGridViews)
      .set({ filters: view.filters })
      .where(eq(savedGridViews.id, view.id));

    const originalGraph = installed.workflow.draftGraph;
    const searchGraph = structuredClone(originalGraph);
    const trigger = searchGraph.nodes.find(
      (node) => node.kind === 'trigger.table_rows'
    );
    if (trigger?.kind !== 'trigger.table_rows') {
      throw new Error('The installed trigger is missing.');
    }
    trigger.configuration.searchQuery = 'Bearer credential-token';
    await handle.db
      .update(workflows)
      .set({ draftGraph: searchGraph })
      .where(eq(workflows.id, installed.workflow.id));
    await expect(
      exportSqliteTemplateBundle(handle.db, exportInput)
    ).rejects.toThrow(/reviewed template allowlist/i);

    const labelGraph = structuredClone(originalGraph);
    labelGraph.nodes[0]!.name = 'https://127.0.0.1/private';
    await handle.db
      .update(workflows)
      .set({ draftGraph: labelGraph })
      .where(eq(workflows.id, installed.workflow.id));
    await expect(
      exportSqliteTemplateBundle(handle.db, exportInput)
    ).rejects.toThrow(/reviewed template allowlist/i);

    const nestedGraph = structuredClone(originalGraph);
    const filter = nestedGraph.nodes.find(
      (node) => node.kind === 'logic.filter'
    );
    if (filter?.kind !== 'logic.filter') {
      throw new Error('The installed filter is missing.');
    }
    filter.configuration.filterTree = {
      children: [
        {
          children: [
            {
              columnId: filter.configuration.filterTree.children.flatMap(
                (child) => ('columnId' in child ? [child.columnId] : [])
              )[0]!,
              operator: 'text_equals',
              value: 'CUSTOMER_PII_SENTINEL_98',
            },
          ],
          combinator: 'and',
        },
      ],
      combinator: 'and',
    };
    await handle.db
      .update(workflows)
      .set({ draftGraph: nestedGraph })
      .where(eq(workflows.id, installed.workflow.id));
    await expect(
      exportSqliteTemplateBundle(handle.db, exportInput)
    ).rejects.toThrow(/reviewed template allowlist/i);
  });

  it('round-trips pinned required, unbound, optional, and historical connector credential contracts', async () => {
    process.env.BYOK_GRID_CONNECTOR_REGISTRY_PATH = fileURLToPath(
      new URL(
        '../../../../examples/connectors/reference/registry.json',
        import.meta.url
      )
    );
    process.env.BYOK_GRID_ALLOW_UNSIGNED_CONNECTOR_REGISTRY = 'true';
    delete process.env.BYOK_TABLE_CONNECTOR_REGISTRY_PATH;
    delete process.env.BYOK_TABLE_ALLOW_UNSIGNED_CONNECTOR_REGISTRY;

    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      userId: ownerId,
      workspaceId,
    });
    const installed = await applySqliteTemplateImport(handle.db, {
      bundle: fixture,
      credentialSelections: selections(),
      digest: preview.digest,
      userId: ownerId,
      workspaceId,
    });
    const sourceDomainColumn = installed.columns.find(
      (column) =>
        column.tableId === installed.flow.source.id && column.name === 'Domain'
    );
    const [unboundHunterColumn] = await handle.db
      .select({ configuration: columns.configuration, id: columns.id })
      .from(columns)
      .where(
        and(
          eq(columns.tableId, installed.flow.source.id),
          eq(columns.name, 'Company enrichment')
        )
      )
      .limit(1);
    if (!sourceDomainColumn || !unboundHunterColumn) {
      throw new Error('The installed source connector columns are incomplete.');
    }
    const unboundHunterConfiguration =
      connectorActionColumnConfigurationSchema.parse(
        unboundHunterColumn.configuration
      );
    await handle.db
      .update(columns)
      .set({
        configuration: {
          ...unboundHunterConfiguration,
          credentialId: null,
        },
      })
      .where(eq(columns.id, unboundHunterColumn.id));

    const historicalHunter = getConnectorManifest('hunter', '1.0.0');
    const sandboxConnector = loadSandboxConnectorRegistry()[0];
    if (!historicalHunter || !sandboxConnector) {
      throw new Error('The pinned connector manifests are unavailable.');
    }
    const historicalHunterCapability =
      projectConnectorCapability(historicalHunter);
    const sandboxCapability = projectConnectorCapability(
      sandboxConnector.manifest
    );
    await createSqliteConnectorActionColumn(handle.db, {
      actionId: 'domain_search',
      allowedHosts: ['api.hunter.io'],
      connectorId: historicalHunter.id,
      connectorVersion: historicalHunter.version,
      credentialId: hunterCredentialId,
      inputBindings: {
        domain: { columnId: sourceDomainColumn.id, kind: 'column' },
      },
      manifestSha256: historicalHunterCapability.manifestSha256,
      name: 'Historical Hunter',
      outputValueType: 'json',
      protocolVersion: historicalHunter.protocolVersion,
      tableId: installed.flow.source.id,
      userId: ownerId,
      workspaceId,
    });
    await createSqliteConnectorActionColumn(handle.db, {
      actionId: 'verify_isolation',
      allowedHosts: ['example.com'],
      artifactSha256: sandboxConnector.artifact.sha256,
      connectorId: sandboxConnector.manifest.id,
      connectorVersion: sandboxConnector.manifest.version,
      credentialId: null,
      inputBindings: {
        value: { columnId: sourceDomainColumn.id, kind: 'column' },
      },
      manifestSha256: sandboxCapability.manifestSha256,
      name: 'Optional sandbox',
      outputValueType: 'text',
      protocolVersion: sandboxConnector.manifest.protocolVersion,
      publisherKeyIds: sandboxConnector.publisherKeyIds,
      registrySha256: sandboxConnector.registrySha256,
      tableId: installed.flow.source.id,
      userId: ownerId,
      workspaceId,
    });

    const sourceRows = await handle.db
      .select()
      .from(rows)
      .where(eq(rows.tableId, installed.flow.source.id));
    const connectorColumn = await handle.db
      .select()
      .from(columns)
      .where(
        and(
          eq(columns.tableId, installed.flow.source.id),
          eq(columns.kind, 'connector')
        )
      )
      .limit(1);
    await handle.db.insert(cells).values({
      columnId: connectorColumn[0]!.id,
      rowId: sourceRows[0]!.id,
      tableId: installed.flow.source.id,
      valueJson: { provider: secretSentinel },
      valueType: 'json',
      workspaceId,
    });

    const orderedTableIds = installed.tables.map((table) => table.id).reverse();
    const exported = await exportSqliteTemplateBundle(handle.db, {
      description: 'Explicit safe export',
      name: 'Safe export',
      tableIds: orderedTableIds,
      userId: ownerId,
      workflowIds: [installed.workflow.id],
      workspaceId,
    });
    const json = JSON.stringify(exported);

    expect(exported.tables.every((table) => table.rows === undefined)).toBe(
      true
    );
    expect(exported.tables.map((table) => table.name)).toEqual(
      [...installed.tables].reverse().map((table) => table.name)
    );
    const installedColumnNamesByTable = new Map(
      installed.tables.map((table) => [
        table.id,
        [
          ...installed.columns
            .filter((column) => column.tableId === table.id)
            .map((column) => column.name),
          ...(table.id === installed.flow.source.id
            ? ['Historical Hunter', 'Optional sandbox']
            : []),
        ],
      ])
    );
    expect(
      exported.tables.map((table) => table.columns.map((column) => column.name))
    ).toEqual(
      orderedTableIds.map((tableId) => installedColumnNamesByTable.get(tableId))
    );
    expect(json).not.toContain(secretSentinel);
    expect(json).not.toContain(hunterCredentialId);
    expect(json).not.toContain(openAICredentialId);
    expect(json).not.toContain(sourceRows[0]!.id);
    expect(exported.workflows.map((workflow) => workflow.name)).toEqual([
      installed.workflow.name,
    ]);
    expect(exported.workflows[0]?.graph).not.toEqual(
      installed.workflow.draftGraph
    );
    expect(exported.requirements.connectors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          connectorId: 'hunter',
          connectorVersion: '1.2.0',
          credentialRequired: true,
        }),
        expect.objectContaining({
          connectorId: 'openai',
          credentialRequired: true,
        }),
        expect.objectContaining({
          connectorId: 'community_reference',
          credentialRequired: false,
        }),
        expect.objectContaining({
          connectorId: 'hunter',
          connectorVersion: '1.0.0',
          credentialRequired: true,
        }),
      ])
    );

    const neighborHunter = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'hunter',
      masterKey,
      name: 'Neighbor Hunter',
      secret: { apiKey: 'neighbor-hunter' },
      userId: neighborId,
      workspaceId: neighborWorkspaceId,
    });
    const neighborOpenAi = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'openai',
      masterKey,
      name: 'Neighbor OpenAI',
      secret: { apiKey: 'neighbor-openai' },
      userId: neighborId,
      workspaceId: neighborWorkspaceId,
    });
    const unboundRequirement = exported.requirements.connectors.find(
      (requirement) =>
        requirement.connectorId === 'hunter' &&
        requirement.connectorVersion === '1.2.0'
    );
    const optionalRequirement = exported.requirements.connectors.find(
      (requirement) => !requirement.credentialRequired
    );
    if (!unboundRequirement || !optionalRequirement) {
      throw new Error('The exported credential requirements are incomplete.');
    }
    const unresolvedSelections = Object.fromEntries(
      exported.requirements.connectors.map((requirement) => [
        requirement.id,
        requirement.id === unboundRequirement.id ||
        !requirement.credentialRequired
          ? null
          : requirement.connectorId === 'hunter'
            ? neighborHunter.id
            : neighborOpenAi.id,
      ])
    );
    const unresolvedPreview = await previewSqliteTemplateImport(handle.db, {
      bundle: exported,
      credentialSelections: unresolvedSelections,
      userId: neighborId,
      workspaceId: neighborWorkspaceId,
    });
    expect(unresolvedPreview.ready).toBe(false);
    expect(unresolvedPreview.unresolvedRequirements).toEqual([
      'Select an active credential for hunter.',
    ]);

    const neighborOptional = await createSqliteEncryptedCredential(handle.db, {
      connectorId: optionalRequirement.connectorId,
      masterKey,
      name: 'Neighbor optional',
      secret: {},
      userId: neighborId,
      workspaceId: neighborWorkspaceId,
    });
    const ownerOptional = await createSqliteEncryptedCredential(handle.db, {
      connectorId: optionalRequirement.connectorId,
      masterKey,
      name: 'Owner optional',
      secret: {},
      userId: ownerId,
      workspaceId,
    });
    const revokedOptional = await createSqliteEncryptedCredential(handle.db, {
      connectorId: optionalRequirement.connectorId,
      masterKey,
      name: 'Revoked optional',
      secret: {},
      userId: neighborId,
      workspaceId: neighborWorkspaceId,
    });
    await revokeSqliteCredential(handle.db, {
      credentialId: revokedOptional.id,
      userId: neighborId,
      workspaceId: neighborWorkspaceId,
    });
    const validRequiredSelections = {
      ...unresolvedSelections,
      [unboundRequirement.id]: neighborHunter.id,
    };
    for (const invalidCredentialId of ['', '   ']) {
      const invalidSelections = {
        ...validRequiredSelections,
        [optionalRequirement.id]: invalidCredentialId,
      };
      await expect(
        previewSqliteTemplateImport(handle.db, {
          bundle: exported,
          credentialSelections: invalidSelections,
          userId: neighborId,
          workspaceId: neighborWorkspaceId,
        })
      ).rejects.toBeInstanceOf(SqliteTemplateValidationError);
      await expect(
        applySqliteTemplateImport(handle.db, {
          bundle: exported,
          credentialSelections: invalidSelections,
          digest: 'a'.repeat(64),
          userId: neighborId,
          workspaceId: neighborWorkspaceId,
        })
      ).rejects.toBeInstanceOf(SqliteTemplateValidationError);
    }

    const nullWorkspaceId = randomUUID();
    await handle.db.insert(workspaces).values({
      id: nullWorkspaceId,
      name: 'Null optional selection',
      slug: 'null-optional-selection',
    });
    await handle.db.insert(workspaceMembers).values({
      role: 'owner',
      userId: ownerId,
      workspaceId: nullWorkspaceId,
    });
    const nullWorkspaceHunter = await createSqliteEncryptedCredential(
      handle.db,
      {
        connectorId: 'hunter',
        masterKey,
        name: 'Null workspace Hunter',
        secret: { apiKey: 'null-workspace-hunter' },
        userId: ownerId,
        workspaceId: nullWorkspaceId,
      }
    );
    const nullWorkspaceOpenAi = await createSqliteEncryptedCredential(
      handle.db,
      {
        connectorId: 'openai',
        masterKey,
        name: 'Null workspace OpenAI',
        secret: { apiKey: 'null-workspace-openai' },
        userId: ownerId,
        workspaceId: nullWorkspaceId,
      }
    );
    const nullSelections = Object.fromEntries(
      exported.requirements.connectors.map((requirement) => [
        requirement.id,
        requirement.credentialRequired
          ? requirement.connectorId === 'hunter'
            ? nullWorkspaceHunter.id
            : nullWorkspaceOpenAi.id
          : null,
      ])
    );
    const omittedOptionalSelections = Object.fromEntries(
      Object.entries(nullSelections).filter(
        ([requirementId]) => requirementId !== optionalRequirement.id
      )
    );
    const nullPreview = await previewSqliteTemplateImport(handle.db, {
      bundle: exported,
      credentialSelections: nullSelections,
      userId: ownerId,
      workspaceId: nullWorkspaceId,
    });
    const omittedOptionalPreview = await previewSqliteTemplateImport(
      handle.db,
      {
        bundle: exported,
        credentialSelections: omittedOptionalSelections,
        userId: ownerId,
        workspaceId: nullWorkspaceId,
      }
    );
    expect(nullPreview.ready).toBe(true);
    expect(omittedOptionalPreview.digest).toBe(nullPreview.digest);
    const nullSelectionResult = await applySqliteTemplateImport(handle.db, {
      bundle: exported,
      credentialSelections: nullSelections,
      digest: nullPreview.digest,
      userId: ownerId,
      workspaceId: nullWorkspaceId,
    });
    await expect(
      applySqliteTemplateImport(handle.db, {
        bundle: exported,
        credentialSelections: omittedOptionalSelections,
        digest: omittedOptionalPreview.digest,
        userId: ownerId,
        workspaceId: nullWorkspaceId,
      })
    ).resolves.toEqual(nullSelectionResult);

    for (const selectedCredentialId of [
      randomUUID(),
      neighborHunter.id,
      ownerOptional.id,
      revokedOptional.id,
    ]) {
      const invalidOptionalPreview = await previewSqliteTemplateImport(
        handle.db,
        {
          bundle: exported,
          credentialSelections: {
            ...validRequiredSelections,
            [optionalRequirement.id]: selectedCredentialId,
          },
          userId: neighborId,
          workspaceId: neighborWorkspaceId,
        }
      );
      expect(invalidOptionalPreview.ready).toBe(false);
      expect(invalidOptionalPreview.unresolvedRequirements.join(' ')).toMatch(
        /not active in this workspace/i
      );
      await expect(
        applySqliteTemplateImport(handle.db, {
          bundle: exported,
          credentialSelections: {
            ...validRequiredSelections,
            [optionalRequirement.id]: selectedCredentialId,
          },
          digest: invalidOptionalPreview.digest,
          userId: neighborId,
          workspaceId: neighborWorkspaceId,
        })
      ).rejects.toBeInstanceOf(SqliteTemplateAccessError);
    }

    const neighborSelections = {
      ...validRequiredSelections,
      [optionalRequirement.id]: neighborOptional.id,
    };
    const neighborPreview = await previewSqliteTemplateImport(handle.db, {
      bundle: exported,
      credentialSelections: neighborSelections,
      userId: neighborId,
      workspaceId: neighborWorkspaceId,
    });
    expect(neighborPreview.ready).toBe(true);
    const roundTripped = await applySqliteTemplateImport(handle.db, {
      bundle: exported,
      credentialSelections: neighborSelections,
      digest: neighborPreview.digest,
      userId: neighborId,
      workspaceId: neighborWorkspaceId,
    });
    expect(roundTripped.tables.map((table) => table.name)).toEqual(
      exported.tables.map((table) => table.name)
    );
    expect(roundTripped.columns.map((column) => column.name)).toEqual(
      exported.tables.flatMap((table) =>
        table.columns.map((column) => column.name)
      )
    );
    expect(roundTripped.workflow.name).toBe(exported.workflows[0]!.name);
  });
});
