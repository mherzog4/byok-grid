import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  connectorActionColumnConfigurationSchema,
  templateBundleSchema,
} from '@byok-grid/domain';
import { parseMasterKey } from '@byok-grid/security';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openSqliteDatabase, type SqliteDatabaseHandle } from './client';
import {
  createSqliteEncryptedCredential,
  revokeSqliteCredential,
} from './credentials';
import { migrateSqliteDatabase } from './migrate';
import {
  cells,
  columns,
  dataTables,
  rows,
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
} from './templates';

const ownerId = '84000000-0000-4000-8000-000000009001';
const neighborId = '84000000-0000-4000-8000-000000009002';
const workspaceId = '84000000-0000-4000-8000-000000009011';
const neighborWorkspaceId = '84000000-0000-4000-8000-000000009012';
const secretSentinel = 'TEMPLATE_SECRET_SENTINEL_84';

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
    for (const suffix of ['', '-shm', '-wal']) {
      rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });

  function selections() {
    return {
      [requirementId('hunter')]: hunterCredentialId,
      [requirementId('openai')]: openAICredentialId,
    };
  }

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

  it('rejects invalid action bindings and preserves UUID-shaped literal data', async () => {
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
    ).rejects.toThrow(/must be number/i);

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
    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle: literalBundle,
      credentialSelections: selections(),
      userId: ownerId,
      workspaceId,
    });
    const installed = await applySqliteTemplateImport(handle.db, {
      bundle: literalBundle,
      credentialSelections: selections(),
      digest: preview.digest,
      userId: ownerId,
      workspaceId,
    });
    const storedOpenAi = await handle.db
      .select({ configuration: columns.configuration })
      .from(columns)
      .where(
        and(
          eq(columns.tableId, installed.flow.source.id),
          eq(columns.name, 'AI qualification')
        )
      )
      .limit(1);
    const configuration = connectorActionColumnConfigurationSchema.parse(
      storedOpenAi[0]?.configuration
    );
    expect(configuration.inputBindings.instructions).toEqual({
      kind: 'literal',
      value: sourceTable.id,
    });
  });

  it('atomically rewrites every bundle ID and leaves the workflow as an unpublished draft', async () => {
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

  it('exports schema without credentials, workspace rows, provider outputs, or secrets', async () => {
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

    const exported = await exportSqliteTemplateBundle(handle.db, {
      description: 'Explicit safe export',
      name: 'Safe export',
      tableIds: installed.tables.map((table) => table.id),
      userId: ownerId,
      workflowIds: [installed.workflow.id],
      workspaceId,
    });
    const json = JSON.stringify(exported);

    expect(exported.tables.every((table) => table.rows === undefined)).toBe(
      true
    );
    expect(json).not.toContain(secretSentinel);
    expect(json).not.toContain(hunterCredentialId);
    expect(json).not.toContain(openAICredentialId);
    expect(json).not.toContain(sourceRows[0]!.id);
    expect(exported.workflows[0]?.graph).not.toEqual(
      installed.workflow.draftGraph
    );
  });
});
