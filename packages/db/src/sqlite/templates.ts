import {
  getBuiltInConnectorManifest,
  getConnectorManifest,
  getRollbackCompatibleConnectorIdentity,
  getSandboxConnector,
  loadSandboxConnectorRegistry,
  projectConnectorCapability,
} from '@byok-table/connectors';
import {
  collectFormulaColumnIds,
  connectorActionColumnConfigurationSchema,
  formulaColumnConfigurationSchema,
  gridViewFilterTreeSchema,
  gridViewSortSchema,
  hasWorkspacePermission,
  MAXIMUM_WORKSPACE_TABLES,
  projectReviewedTemplateConnectorLiteral,
  projectReviewedTemplateFormulaExpression,
  projectReviewedTemplateView,
  projectReviewedTemplateWorkflow,
  templateBundleSchema,
  templateCredentialSelectionSchema,
  workflowDefinitionRequestSchema,
  type ConnectorActionInputBinding,
  type TemplateBundle,
  type WorkflowGraph,
} from '@byok-table/domain';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { createHash, randomUUID } from 'node:crypto';
import { serializeSqliteCellValue } from './cell-values';
import {
  type SqliteDatabase,
  type SqliteTransaction,
  withSqliteWriteTransaction,
} from './client';
import { requireSqliteConnectorExecutionAllowed } from './connector-revocations';
import { recomputeDependentSqliteFormulasForRow } from './formulas';
import {
  cells,
  columnDependencies,
  columns,
  connectorColumnPins,
  credentials,
  dataTables,
  rows,
  savedGridViews,
  templateInstallations,
  webhookDestinations,
  workflows,
  workspaceMembers,
} from './schema';
import type { SqliteWorkflowSummary } from './workflows';

/** Raised when a template request cannot access the selected workspace resources. */
export class SqliteTemplateAccessError extends Error {}
/** Raised when a template conflicts with current workspace state. */
export class SqliteTemplateConflictError extends Error {}
/** Raised when a template or its import selections are invalid. */
export class SqliteTemplateValidationError extends Error {}

/** Active credential metadata safe to show during template preview. */
export interface SqliteTemplateCredentialChoice {
  readonly id: string;
  readonly name: string;
}

/** One connector requirement and its safe workspace credential choices. */
export interface SqliteTemplateCredentialRequirement {
  readonly actionId: string;
  readonly choices: readonly SqliteTemplateCredentialChoice[];
  readonly connectorId: string;
  readonly connectorVersion: string;
  readonly credentialRequired: boolean;
  readonly id: string;
  readonly selectedCredentialId: string | null;
}

/** Counts of resources contained in a parsed template bundle. */
export interface SqliteTemplateResourceSummary {
  readonly columns: number;
  readonly rows: number;
  readonly tables: number;
  readonly views: number;
  readonly workflows: number;
}

/** Safe names and counts for resources that a template import will create. */
export interface SqliteTemplateImportPlan {
  readonly tables: readonly {
    readonly columns: readonly string[];
    readonly name: string;
    readonly rows: number;
  }[];
  readonly views: readonly string[];
  readonly workflows: readonly string[];
}

/** Read-only result of validating a template import. */
export interface SqliteTemplateImportPreview {
  readonly creates: SqliteTemplateImportPlan;
  readonly digest: string;
  readonly name: string;
  readonly ready: boolean;
  readonly requirements: readonly SqliteTemplateCredentialRequirement[];
  readonly resources: SqliteTemplateResourceSummary;
  readonly templateId: string;
  readonly unresolvedRequirements: readonly string[];
  readonly version: string;
}

/** A table created by a template import. */
export interface SqliteTemplateCreatedTableSummary {
  readonly id: string;
  readonly name: string;
}

/** A column created by a template import. */
export interface SqliteTemplateCreatedColumnSummary {
  readonly id: string;
  readonly kind: 'connector' | 'formula' | 'function' | 'input';
  readonly name: string;
  readonly tableId: string;
  readonly valueType:
    'boolean' | 'empty' | 'json' | 'number' | 'text' | 'timestamp';
}

/** Created source and branch destination resources. */
export interface SqliteTemplateFlowResourceSummary {
  readonly matched: SqliteTemplateCreatedTableSummary | null;
  readonly rejected: SqliteTemplateCreatedTableSummary | null;
  readonly source: SqliteTemplateCreatedTableSummary;
}

/** Result of atomically installing a template as a workflow draft. */
export interface SqliteTemplateImportResult {
  readonly columns: readonly SqliteTemplateCreatedColumnSummary[];
  readonly flow: SqliteTemplateFlowResourceSummary;
  readonly resources: SqliteTemplateResourceSummary;
  readonly tables: readonly SqliteTemplateCreatedTableSummary[];
  readonly workflow: SqliteWorkflowSummary;
}

/** Credential selections keyed by bundle connector requirement ID. */
export type SqliteTemplateCredentialSelections = Readonly<
  Record<string, string | null | undefined>
>;

type NormalizedTemplateCredentialSelections = Readonly<
  Record<string, string | null>
>;

interface TemplateImportScope {
  readonly bundle: unknown;
  readonly credentialSelections: SqliteTemplateCredentialSelections;
  readonly userId: string;
  readonly workspaceId: string;
}

/** Validates a strict bundle and credential selections without writing to SQLite. */
export async function previewSqliteTemplateImport(
  db: SqliteDatabase,
  input: TemplateImportScope
): Promise<SqliteTemplateImportPreview> {
  const bundle = parseBundle(input.bundle);
  const credentialSelections = normalizeCredentialSelections(
    bundle,
    input.credentialSelections
  );
  await requireWorkspacePermission(db, input, 'schema.manage');
  const inspection = inspectInstalledRequirements(bundle);
  const choices = await activeCredentialChoices(db, input.workspaceId);
  const requirements = bundle.requirements.connectors.map((requirement) => {
    const selectedCredentialId = credentialSelections[requirement.id] ?? null;
    return {
      actionId: requirement.actionId,
      choices: (choices.get(requirement.connectorId) ?? []).map(
        ({ id, name }) => ({ id, name })
      ),
      connectorId: requirement.connectorId,
      connectorVersion: requirement.connectorVersion,
      credentialRequired: requirement.credentialRequired,
      id: requirement.id,
      selectedCredentialId,
    };
  });
  const unresolvedRequirements = [...inspection.unresolved];
  for (const requirement of requirements) {
    const selectedCredentialIsActive = requirement.choices.some(
      (choice) => choice.id === requirement.selectedCredentialId
    );
    if (
      requirement.selectedCredentialId !== null &&
      !selectedCredentialIsActive
    ) {
      unresolvedRequirements.push(
        `The selected ${requirement.connectorId} credential is not active in this workspace.`
      );
    } else if (
      requirement.credentialRequired &&
      requirement.selectedCredentialId === null
    ) {
      unresolvedRequirements.push(
        `Select an active credential for ${requirement.connectorId}.`
      );
    }
  }
  try {
    await assertWorkspaceCapacityAndNames(db, input.workspaceId, bundle);
  } catch (error) {
    if (
      error instanceof SqliteTemplateConflictError ||
      error instanceof SqliteTemplateValidationError
    ) {
      unresolvedRequirements.push(error.message);
    } else {
      throw error;
    }
  }
  return {
    creates: {
      tables: bundle.tables.map((table) => ({
        columns: table.columns.map((column) => column.name),
        name: table.name,
        rows: table.rows?.values.length ?? 0,
      })),
      views: bundle.views.map((view) => view.name),
      workflows: bundle.workflows.map((workflow) => workflow.name),
    },
    digest: importDigest(
      bundle,
      input.workspaceId,
      credentialSelections,
      inspection
    ),
    name: bundle.name,
    ready: unresolvedRequirements.length === 0,
    requirements,
    resources: summarizeBundle(bundle),
    templateId: bundle.id,
    unresolvedRequirements,
    version: bundle.version,
  };
}

/** Installs a parsed template in one immediate SQLite transaction. */
export async function applySqliteTemplateImport(
  db: SqliteDatabase,
  input: TemplateImportScope & { readonly digest: string }
): Promise<SqliteTemplateImportResult> {
  const bundle = parseBundle(input.bundle);
  const credentialSelections = normalizeCredentialSelections(
    bundle,
    input.credentialSelections
  );
  const bundleDigest = sha256(canonicalJson(bundle));
  const requestFingerprint = importRequestFingerprint(
    bundle,
    input.workspaceId,
    credentialSelections
  );

  await requireWorkspacePermission(db, input, 'schema.manage');
  const replay = await findTemplateInstallationByRequestDigest(
    db,
    input.workspaceId,
    input.digest
  );
  if (replay) {
    if (replay.requestFingerprint === requestFingerprint) {
      return parseStoredTemplateImportResult(replay.result);
    }
    throw new SqliteTemplateConflictError(
      'This template preview digest was already used with a different request.'
    );
  }
  if (await templateInstallationExists(db, input.workspaceId, bundle.id)) {
    throw new SqliteTemplateConflictError(
      'A different installation already exists for this template.'
    );
  }

  return withSqliteWriteTransaction(db, async (tx) => {
    await requireWorkspacePermission(tx, input, 'schema.manage');
    const concurrentReplay = await findTemplateInstallationByRequestDigest(
      tx,
      input.workspaceId,
      input.digest
    );
    if (concurrentReplay) {
      if (concurrentReplay.requestFingerprint === requestFingerprint) {
        return parseStoredTemplateImportResult(concurrentReplay.result);
      }
      throw new SqliteTemplateConflictError(
        'This template preview digest was already used with a different request.'
      );
    }
    if (await templateInstallationExists(tx, input.workspaceId, bundle.id)) {
      throw new SqliteTemplateConflictError(
        'A different installation already exists for this template.'
      );
    }

    const installed = installedRequirements(bundle);
    if (
      input.digest !==
      importDigest(bundle, input.workspaceId, credentialSelections, {
        installed,
        unresolved: [],
      })
    ) {
      throw new SqliteTemplateConflictError(
        'The template preview no longer matches this apply request.'
      );
    }
    const selectedCredentials = await resolveSelectedCredentials(
      tx,
      input.workspaceId,
      bundle,
      credentialSelections
    );
    await assertWorkspaceCapacityAndNames(tx, input.workspaceId, bundle);
    for (const requirement of bundle.requirements.connectors) {
      const identity = installed.get(requirement.id);
      if (!identity) throw new Error('Installed template requirement missing.');
      await requireSqliteConnectorExecutionAllowed(tx, input.workspaceId, {
        artifactSha256: identity.artifactSha256,
        connectorId: identity.connectorId,
        connectorVersion: identity.connectorVersion,
        publisherKeyIds: identity.publisherKeyIds,
      });
    }

    const ids = allocateBundleIds(bundle);
    const createdTables: SqliteTemplateCreatedTableSummary[] = [];
    for (const table of bundle.tables) {
      const tableId = requiredMappedId(ids, table.id);
      await tx.insert(dataTables).values({
        id: tableId,
        name: table.name,
        workspaceId: input.workspaceId,
      });
      createdTables.push({ id: tableId, name: table.name });
      const inputColumns = table.columns.flatMap((column, index) =>
        column.kind === 'input'
          ? [
              {
                id: requiredMappedId(ids, column.id),
                kind: 'input' as const,
                name: column.name,
                position: position('c', index),
                tableId,
                valueType: column.valueType,
                workspaceId: input.workspaceId,
              },
            ]
          : []
      );
      if (inputColumns.length > 0) {
        await tx.insert(columns).values(inputColumns);
      }
    }

    const formulaDependencies: Array<{
      columnId: string;
      dependsOnColumnId: string;
      tableId: string;
      workspaceId: string;
    }> = [];
    for (const table of bundle.tables) {
      const tableId = requiredMappedId(ids, table.id);
      for (const [index, column] of table.columns.entries()) {
        if (column.kind !== 'formula') continue;
        const expression = rewriteIds(column.configuration.expression, ids);
        const configuration = formulaColumnConfigurationSchema.parse({
          expression,
          version: 1,
        });
        const columnId = requiredMappedId(ids, column.id);
        await tx.insert(columns).values({
          configuration,
          id: columnId,
          kind: 'formula',
          name: column.name,
          position: position('c', index),
          tableId,
          valueType: column.valueType,
          workspaceId: input.workspaceId,
        });
        formulaDependencies.push(
          ...collectFormulaColumnIds(configuration.expression).map(
            (dependsOnColumnId) => ({
              columnId,
              dependsOnColumnId,
              tableId,
              workspaceId: input.workspaceId,
            })
          )
        );
      }
    }

    for (const table of bundle.tables) {
      const tableId = requiredMappedId(ids, table.id);
      for (const [index, column] of table.columns.entries()) {
        if (column.kind !== 'connector') continue;
        const requirement = bundle.requirements.connectors.find(
          (item) => item.id === column.requirementId
        );
        const identity = installed.get(column.requirementId);
        if (!requirement || !identity) {
          throw new Error(
            'Connector requirement missing after bundle parsing.'
          );
        }
        const inputBindings: Readonly<
          Record<string, ConnectorActionInputBinding>
        > = rewriteIds(column.inputBindings, ids);
        const configuration = connectorActionColumnConfigurationSchema.parse({
          actionId: identity.actionId,
          allowedHosts: identity.allowedHosts,
          artifactSha256: identity.artifactSha256,
          connectorId: identity.connectorId,
          connectorVersion: identity.connectorVersion,
          credentialId: selectedCredentials.get(requirement.id) ?? null,
          inputBindings,
          kind: 'connector_action',
          manifestSha256: identity.manifestSha256,
          outputValueType: column.outputValueType,
          protocolVersion: identity.protocolVersion,
          publisherKeyIds: identity.publisherKeyIds,
          registrySha256: identity.registrySha256,
          runMode: column.runMode,
        });
        const rollback = getRollbackCompatibleConnectorIdentity({
          id: configuration.connectorId,
          protocolVersion: configuration.protocolVersion,
          version: configuration.connectorVersion,
        });
        if (!rollback) {
          throw new SqliteTemplateValidationError(
            `Connector ${configuration.connectorId}@${configuration.connectorVersion} is not rollback compatible.`
          );
        }
        const rollbackIsBuiltIn = Boolean(
          getBuiltInConnectorManifest(
            configuration.connectorId,
            rollback.version
          )
        );
        const columnId = requiredMappedId(ids, column.id);
        await tx.insert(columns).values({
          configuration: {
            actionId: configuration.actionId,
            artifactSha256: rollbackIsBuiltIn
              ? null
              : configuration.artifactSha256,
            connectorId: configuration.connectorId,
            connectorVersion: rollback.version,
            credentialId: configuration.credentialId,
            inputBindings: configuration.inputBindings,
            kind: configuration.kind,
            outputValueType: configuration.outputValueType,
            protocolVersion: rollback.protocolVersion,
            publisherKeyIds: rollbackIsBuiltIn
              ? []
              : configuration.publisherKeyIds,
            registrySha256: rollbackIsBuiltIn
              ? null
              : configuration.registrySha256,
            runMode: configuration.runMode,
          },
          id: columnId,
          kind: 'connector',
          name: column.name,
          position: position('c', index),
          tableId,
          valueType: column.outputValueType,
          workspaceId: input.workspaceId,
        });
        await tx.insert(connectorColumnPins).values({
          allowedHosts: configuration.allowedHosts,
          artifactSha256: configuration.artifactSha256,
          columnId,
          connectorVersion: configuration.connectorVersion,
          manifestSha256: configuration.manifestSha256,
          protocolVersion: configuration.protocolVersion,
          publisherKeyIds: configuration.publisherKeyIds,
          registrySha256: configuration.registrySha256,
          tableId,
          workspaceId: input.workspaceId,
        });
        const sourceColumnIds = Object.values(
          configuration.inputBindings
        ).flatMap((binding) =>
          binding.kind === 'column' ? [binding.columnId] : []
        );
        if (sourceColumnIds.length > 0) {
          await tx.insert(columnDependencies).values(
            [...new Set(sourceColumnIds)].map((dependsOnColumnId) => ({
              columnId,
              dependsOnColumnId,
              tableId,
              workspaceId: input.workspaceId,
            }))
          );
        }
      }
    }

    if (formulaDependencies.length > 0) {
      await tx.insert(columnDependencies).values(formulaDependencies);
    }

    for (const view of bundle.views) {
      await tx.insert(savedGridViews).values({
        createdByUserId: input.userId,
        filters: rewriteIds(view.filterTree, ids),
        id: requiredMappedId(ids, view.id),
        name: view.name,
        sort: view.sort ? rewriteIds(view.sort, ids) : null,
        tableId: requiredMappedId(ids, view.tableId),
        workspaceId: input.workspaceId,
      });
    }

    for (const table of bundle.tables) {
      const tableId = requiredMappedId(ids, table.id);
      for (const [index, row] of (table.rows?.values ?? []).entries()) {
        const rowId = requiredMappedId(ids, row.id);
        await tx.insert(rows).values({
          id: rowId,
          position: position('r', index),
          tableId,
          workspaceId: input.workspaceId,
        });
        const values = Object.entries(row.values).flatMap(
          ([bundleColumnId, value]) =>
            value.type === 'empty'
              ? []
              : [
                  {
                    ...serializeSqliteCellValue(value),
                    columnId: requiredMappedId(ids, bundleColumnId),
                    rowId,
                    tableId,
                    workspaceId: input.workspaceId,
                  },
                ]
        );
        if (values.length > 0) await tx.insert(cells).values(values);
        await recomputeDependentSqliteFormulasForRow(tx, {
          changedColumnIds: Object.keys(row.values).map((id) =>
            requiredMappedId(ids, id)
          ),
          rowId,
          tableId,
          workspaceId: input.workspaceId,
        });
      }
    }

    const createdWorkflows: SqliteWorkflowSummary[] = [];
    for (const workflow of bundle.workflows) {
      const graph = workflowDefinitionRequestSchema.shape.graph.parse(
        rewriteIds(workflow.graph, ids)
      );
      const now = new Date();
      const workflowId = requiredMappedId(ids, workflow.id);
      const draftDigest = sha256(canonicalJson(graph));
      await tx.insert(workflows).values({
        createdAt: now,
        createdByUserId: input.userId,
        draftDigest,
        draftGraph: graph,
        id: workflowId,
        name: workflow.name,
        updatedAt: now,
        workspaceId: input.workspaceId,
      });
      createdWorkflows.push({
        createdAt: now,
        draftDigest,
        draftGraph: graph,
        draftRevision: 1,
        id: workflowId,
        name: workflow.name,
        publishedVersion: null,
        state: 'draft',
        updatedAt: now,
        workspaceId: input.workspaceId,
      });
    }
    const workflow = createdWorkflows[0];
    if (!workflow) throw new Error('A parsed template has no workflow.');
    const createdColumnRecords = await tx
      .select({
        id: columns.id,
        kind: columns.kind,
        name: columns.name,
        tableId: columns.tableId,
        valueType: columns.valueType,
      })
      .from(columns)
      .where(
        and(
          eq(columns.workspaceId, input.workspaceId),
          inArray(
            columns.tableId,
            createdTables.map((table) => table.id)
          )
        )
      );
    const createdColumnById = new Map(
      createdColumnRecords.map((column) => [column.id, column])
    );
    const createdColumns = bundle.tables.flatMap((table) =>
      table.columns.map((column) => {
        const created = createdColumnById.get(requiredMappedId(ids, column.id));
        if (!created) throw new Error('A template column was not created.');
        return created;
      })
    );
    const result: SqliteTemplateImportResult = {
      columns: createdColumns,
      flow: importedFlowSummary(bundle, ids, createdTables),
      resources: summarizeBundle(bundle),
      tables: createdTables,
      workflow,
    };
    await tx.insert(templateInstallations).values({
      bundleDigest,
      id: randomUUID(),
      requestDigest: input.digest,
      requestFingerprint,
      result,
      templateId: bundle.id,
      workspaceId: input.workspaceId,
    });
    return result;
  });
}

/** Explicit IDs allowed in a portable SQLite template export. */
export interface SqliteTemplateExportInput {
  readonly name: string;
  readonly description: string;
  readonly tableIds: readonly string[];
  readonly userId: string;
  readonly workflowIds: readonly string[];
  readonly workspaceId: string;
}

/** Exports selected schema and workflows without copying workspace row data. */
export async function exportSqliteTemplateBundle(
  db: SqliteDatabase,
  input: SqliteTemplateExportInput
): Promise<TemplateBundle> {
  if (
    input.tableIds.length === 0 ||
    input.workflowIds.length === 0 ||
    new Set(input.tableIds).size !== input.tableIds.length ||
    new Set(input.workflowIds).size !== input.workflowIds.length
  ) {
    throw new SqliteTemplateValidationError(
      'Template export requires unique explicit table and workflow IDs.'
    );
  }
  await requireWorkspacePermission(db, input, 'data.read');
  const selectedTableRecords = await db
    .select()
    .from(dataTables)
    .where(
      and(
        eq(dataTables.workspaceId, input.workspaceId),
        inArray(dataTables.id, [...input.tableIds]),
        isNull(dataTables.archivedAt)
      )
    );
  if (selectedTableRecords.length !== input.tableIds.length) {
    throw new SqliteTemplateAccessError(
      'One or more selected tables are not accessible.'
    );
  }
  const selectedTableById = new Map(
    selectedTableRecords.map((table) => [table.id, table])
  );
  const selectedTables = input.tableIds.map((id) => {
    const table = selectedTableById.get(id);
    if (!table) throw new SqliteTemplateAccessError('Table not found.');
    return table;
  });
  const selectedColumns = await db
    .select({ column: columns, pin: connectorColumnPins })
    .from(columns)
    .leftJoin(
      connectorColumnPins,
      and(
        eq(connectorColumnPins.columnId, columns.id),
        eq(connectorColumnPins.tableId, columns.tableId),
        eq(connectorColumnPins.workspaceId, columns.workspaceId)
      )
    )
    .where(
      and(
        eq(columns.workspaceId, input.workspaceId),
        inArray(columns.tableId, [...input.tableIds]),
        isNull(columns.archivedAt)
      )
    )
    .orderBy(asc(columns.position), asc(columns.id));
  const selectedWorkflowRecords = await db
    .select()
    .from(workflows)
    .where(
      and(
        eq(workflows.workspaceId, input.workspaceId),
        inArray(workflows.id, [...input.workflowIds])
      )
    );
  if (selectedWorkflowRecords.length !== input.workflowIds.length) {
    throw new SqliteTemplateAccessError(
      'One or more selected workflows are not accessible.'
    );
  }
  const selectedWorkflowById = new Map(
    selectedWorkflowRecords.map((workflow) => [workflow.id, workflow])
  );
  const selectedWorkflows = input.workflowIds.map((id) => {
    const workflow = selectedWorkflowById.get(id);
    if (!workflow) throw new SqliteTemplateAccessError('Workflow not found.');
    return workflow;
  });
  const parsedGraphs = selectedWorkflows.map((workflow) => ({
    graph: workflowDefinitionRequestSchema.shape.graph.parse(
      workflow.draftGraph
    ),
    workflow,
  }));
  const referencedViewIds = [
    ...new Set(
      parsedGraphs.flatMap(({ graph }) =>
        graph.nodes.flatMap((node) =>
          node.kind === 'trigger.table_rows' && node.configuration.viewId
            ? [node.configuration.viewId]
            : []
        )
      )
    ),
  ];
  const referencedWebhookDestinationIds = [
    ...new Set(
      parsedGraphs.flatMap(({ graph }) =>
        graph.nodes.flatMap((node) =>
          node.kind === 'destination.send_webhook'
            ? [node.configuration.destinationId]
            : []
        )
      )
    ),
  ];
  const selectedWebhookDestinations =
    referencedWebhookDestinationIds.length === 0
      ? []
      : await db
          .select({
            id: webhookDestinations.id,
            tableId: webhookDestinations.tableId,
          })
          .from(webhookDestinations)
          .where(
            and(
              eq(webhookDestinations.workspaceId, input.workspaceId),
              inArray(webhookDestinations.id, referencedWebhookDestinationIds),
              inArray(webhookDestinations.tableId, [...input.tableIds])
            )
          );
  if (
    selectedWebhookDestinations.length !==
    referencedWebhookDestinationIds.length
  ) {
    throw new SqliteTemplateValidationError(
      'Every exported webhook destination must exist on an included table.'
    );
  }
  const selectedViews =
    referencedViewIds.length === 0
      ? []
      : await db
          .select()
          .from(savedGridViews)
          .where(
            and(
              eq(savedGridViews.workspaceId, input.workspaceId),
              inArray(savedGridViews.id, referencedViewIds),
              inArray(savedGridViews.tableId, [...input.tableIds])
            )
          );
  if (selectedViews.length !== referencedViewIds.length) {
    throw new SqliteTemplateValidationError(
      'Every exported workflow view must be included with its table.'
    );
  }
  const oldIds = [
    ...input.tableIds,
    ...selectedColumns.map(({ column }) => column.id),
    ...selectedViews.map((view) => view.id),
    ...selectedWebhookDestinations.map((destination) => destination.id),
    ...selectedWorkflows.map((workflow) => workflow.id),
  ];
  const ids = new Map(oldIds.map((id) => [id, randomUUID()]));
  const sandboxConnectors = loadSandboxConnectorRegistry();
  const connectorRequirements = selectedColumns.flatMap(({ column, pin }) => {
    if (column.kind !== 'connector') return [];
    const configuration = connectorActionColumnConfigurationSchema.safeParse(
      column.configuration
    );
    if (!configuration.success || !pin?.manifestSha256) {
      throw new SqliteTemplateValidationError(
        `Connector column ${column.name} cannot be exported safely.`
      );
    }
    const manifest = getConnectorManifest(
      configuration.data.connectorId,
      pin.connectorVersion,
      sandboxConnectors
    );
    if (
      !manifest ||
      manifest.protocolVersion !== pin.protocolVersion ||
      projectConnectorCapability(manifest).manifestSha256 !== pin.manifestSha256
    ) {
      throw new SqliteTemplateValidationError(
        `Connector column ${column.name} does not match its pinned manifest.`
      );
    }
    const action = manifest.actions.find(
      (candidate) => candidate.id === configuration.data.actionId
    );
    if (
      !action ||
      action.cellOutput.valueType !== configuration.data.outputValueType
    ) {
      throw new SqliteTemplateValidationError(
        `Connector column ${column.name} does not match its pinned action.`
      );
    }
    const requirementId = randomUUID();
    return [
      {
        columnId: column.id,
        requirement: {
          actionId: action.id,
          connectorId: manifest.id,
          connectorVersion: manifest.version,
          credentialRequired: manifest.credentialRequired,
          id: requirementId,
          manifestSha256: pin.manifestSha256,
          protocolVersion: manifest.protocolVersion,
        },
      },
    ];
  });
  const requirementByColumn = new Map(
    connectorRequirements.map((item) => [item.columnId, item.requirement])
  );
  const bundle = {
    description: input.description,
    id: randomUUID(),
    kind: 'byok-table.template' as const,
    name: input.name,
    requirements: {
      connectors: connectorRequirements.map(({ requirement }) => requirement),
      optionalDestinations: referencedWebhookDestinationIds.map((id) => ({
        enabledByDefault: false as const,
        id: requiredMappedId(ids, id),
        kind: 'webhook' as const,
      })),
    },
    schemaVersion: 1 as const,
    tables: selectedTables.map((table) => {
      const tableColumns = selectedColumns.filter(
        ({ column }) => column.tableId === table.id
      );
      return {
        columns: tableColumns.map(({ column, pin }) => {
          if (column.kind === 'input') {
            return {
              id: requiredMappedId(ids, column.id),
              kind: 'input' as const,
              name: column.name,
              valueType: requireEditableValueType(column.valueType),
            };
          }
          if (column.kind === 'formula') {
            const configuration = formulaColumnConfigurationSchema.parse(
              column.configuration
            );
            return {
              configuration: rewriteIds(
                {
                  ...configuration,
                  expression: projectReviewedTemplateFormulaExpression(
                    configuration.expression
                  ),
                },
                ids
              ),
              id: requiredMappedId(ids, column.id),
              kind: 'formula' as const,
              name: column.name,
              valueType: requireNonEmptyValueType(column.valueType),
            };
          }
          const configuration = connectorActionColumnConfigurationSchema.parse(
            column.configuration
          );
          const requirement = requirementByColumn.get(column.id);
          if (!pin || !pin.manifestSha256 || !requirement) {
            throw new SqliteTemplateValidationError(
              `Connector column ${column.name} is missing installed provenance.`
            );
          }
          return {
            id: requiredMappedId(ids, column.id),
            inputBindings: rewriteIds(
              Object.fromEntries(
                Object.entries(configuration.inputBindings).map(
                  ([key, binding]) => [
                    key,
                    binding.kind === 'literal'
                      ? {
                          ...binding,
                          value: projectReviewedTemplateConnectorLiteral(
                            requirement,
                            key,
                            binding.value
                          ),
                        }
                      : binding,
                  ]
                )
              ),
              ids
            ),
            kind: 'connector' as const,
            name: column.name,
            outputValueType: configuration.outputValueType,
            requirementId: requirement.id,
            runMode: configuration.runMode,
          };
        }),
        id: requiredMappedId(ids, table.id),
        name: table.name,
      };
    }),
    version: '1.0.0',
    views: selectedViews.map((view) => {
      const projected = projectReviewedTemplateView({
        filterTree: gridViewFilterTreeSchema.parse(view.filters),
        id: view.id,
        name: view.name,
        sort: gridViewSortSchema.nullable().parse(view.sort),
        tableId: view.tableId,
      });
      return {
        filterTree: rewriteIds(projected.filterTree, ids),
        id: requiredMappedId(ids, projected.id),
        name: projected.name,
        sort: projected.sort ? rewriteIds(projected.sort, ids) : null,
        tableId: requiredMappedId(ids, projected.tableId),
      };
    }),
    workflows: parsedGraphs.map(({ graph, workflow }) => {
      const projected = projectReviewedTemplateWorkflow({
        graph,
        id: workflow.id,
        name: workflow.name,
      });
      return {
        graph: rewriteWorkflowGraphForExport(projected.graph, ids),
        id: requiredMappedId(ids, projected.id),
        name: projected.name,
      };
    }),
  };
  return templateBundleSchema.parse(bundle);
}

interface InstalledRequirement {
  readonly actionId: string;
  readonly allowedHosts: readonly string[];
  readonly artifactSha256: string | null;
  readonly connectorId: string;
  readonly connectorVersion: string;
  readonly manifestSha256: string;
  readonly protocolVersion: '1.0' | '1.1' | '1.2';
  readonly publisherKeyIds: readonly string[];
  readonly registrySha256: string | null;
}

interface InstalledRequirementInspection {
  readonly installed: ReadonlyMap<string, InstalledRequirement>;
  readonly unresolved: readonly string[];
}

function inspectInstalledRequirements(
  bundle: TemplateBundle
): InstalledRequirementInspection {
  const installed = new Map<string, InstalledRequirement>();
  const unresolved: string[] = [];
  for (const requirement of bundle.requirements.connectors) {
    try {
      installed.set(
        requirement.id,
        resolveInstalledRequirement(bundle, requirement)
      );
    } catch (error) {
      if (error instanceof SqliteTemplateValidationError) {
        unresolved.push(error.message);
      } else {
        throw error;
      }
    }
  }
  return { installed, unresolved };
}

function installedRequirements(
  bundle: TemplateBundle
): Map<string, InstalledRequirement> {
  const inspection = inspectInstalledRequirements(bundle);
  const first = inspection.unresolved[0];
  if (first) throw new SqliteTemplateValidationError(first);
  return new Map(inspection.installed);
}

function resolveInstalledRequirement(
  bundle: TemplateBundle,
  requirement: TemplateBundle['requirements']['connectors'][number]
): InstalledRequirement {
  const sandboxConnectors = loadSandboxConnectorRegistry();
  const manifest = getConnectorManifest(
    requirement.connectorId,
    requirement.connectorVersion,
    sandboxConnectors
  );
  if (!manifest) {
    throw new SqliteTemplateValidationError(
      `Connector ${requirement.connectorId}@${requirement.connectorVersion} is not installed.`
    );
  }
  const manifestSha256 = projectConnectorCapability(manifest).manifestSha256;
  if (
    manifest.protocolVersion !== requirement.protocolVersion ||
    manifestSha256 !== requirement.manifestSha256
  ) {
    throw new SqliteTemplateValidationError(
      `Connector ${requirement.connectorId}@${requirement.connectorVersion} identity does not match its installed manifest.`
    );
  }
  if (manifest.credentialRequired !== requirement.credentialRequired) {
    throw new SqliteTemplateValidationError(
      `Connector ${requirement.connectorId} credential requirement does not match its installed manifest.`
    );
  }
  const action = manifest.actions.find(
    (candidate: (typeof manifest.actions)[number]) =>
      candidate.id === requirement.actionId
  );
  if (!action) {
    throw new SqliteTemplateValidationError(
      `Connector action ${requirement.connectorId}.${requirement.actionId} is not installed.`
    );
  }
  const referencedColumns = bundle.tables.flatMap((table) =>
    table.columns.filter(
      (column) =>
        column.kind === 'connector' && column.requirementId === requirement.id
    )
  );
  for (const column of referencedColumns) {
    if (
      column.kind !== 'connector' ||
      column.outputValueType !== action.cellOutput.valueType
    ) {
      throw new SqliteTemplateValidationError(
        `Connector column ${column.name} does not match the installed action manifest.`
      );
    }
    validateConnectorBindings(
      column.name,
      column.inputBindings,
      action.inputFields
    );
    if (
      !getRollbackCompatibleConnectorIdentity({
        id: manifest.id,
        protocolVersion: manifest.protocolVersion,
        version: manifest.version,
      })
    ) {
      throw new SqliteTemplateValidationError(
        `Connector ${manifest.id}@${manifest.version} is not rollback compatible.`
      );
    }
  }
  const sandbox = getSandboxConnector(
    manifest.id,
    manifest.version,
    sandboxConnectors
  );
  return {
    actionId: action.id,
    allowedHosts:
      action.hostPolicy.kind === 'fixed' ? [...action.hostPolicy.hosts] : [],
    artifactSha256: sandbox?.artifact.sha256 ?? null,
    connectorId: manifest.id,
    connectorVersion: manifest.version,
    manifestSha256,
    protocolVersion: manifest.protocolVersion,
    publisherKeyIds: sandbox?.publisherKeyIds ?? [],
    registrySha256: sandbox?.registrySha256 ?? null,
  };
}

function validateConnectorBindings(
  columnName: string,
  bindings: Readonly<Record<string, ConnectorActionInputBinding>>,
  fields: readonly {
    readonly key: string;
    readonly required: boolean;
    readonly source: 'column' | 'literal';
    readonly valueType?: 'boolean' | 'json' | 'number' | 'text';
  }[]
): void {
  const fieldsByKey = new Map(fields.map((field) => [field.key, field]));
  for (const field of fields) {
    if (field.required && bindings[field.key] === undefined) {
      throw new SqliteTemplateValidationError(
        `Connector column ${columnName} is missing required input ${field.key}.`
      );
    }
  }
  for (const [key, binding] of Object.entries(bindings)) {
    const field = fieldsByKey.get(key);
    if (!field) {
      throw new SqliteTemplateValidationError(
        `Connector column ${columnName} has unknown input ${key}.`
      );
    }
    if (field.source !== binding.kind) {
      throw new SqliteTemplateValidationError(
        `Connector column ${columnName} input ${key} must use a ${field.source} binding.`
      );
    }
    if (
      binding.kind === 'literal' &&
      field.valueType !== undefined &&
      !literalMatchesValueType(binding.value, field.valueType)
    ) {
      throw new SqliteTemplateValidationError(
        `Connector column ${columnName} input ${key} must be ${field.valueType}.`
      );
    }
  }
}

function literalMatchesValueType(
  value: unknown,
  valueType: 'boolean' | 'json' | 'number' | 'text'
): boolean {
  if (valueType === 'json') return true;
  if (valueType === 'number') {
    return typeof value === 'number' && Number.isFinite(value);
  }
  return typeof value === (valueType === 'text' ? 'string' : valueType);
}

async function activeCredentialChoices(
  db: Pick<SqliteDatabase, 'select'> | SqliteTransaction,
  workspaceId: string
): Promise<Map<string, Array<{ id: string; name: string }>>> {
  const records = await db
    .select({
      connectorId: credentials.connectorId,
      id: credentials.id,
      name: credentials.name,
    })
    .from(credentials)
    .where(
      and(
        eq(credentials.workspaceId, workspaceId),
        isNull(credentials.revokedAt)
      )
    );
  const result = new Map<string, Array<{ id: string; name: string }>>();
  for (const record of records) {
    result.set(record.connectorId, [
      ...(result.get(record.connectorId) ?? []),
      { id: record.id, name: record.name },
    ]);
  }
  return result;
}

async function resolveSelectedCredentials(
  tx: SqliteTransaction,
  workspaceId: string,
  bundle: TemplateBundle,
  selections: NormalizedTemplateCredentialSelections
): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>();
  for (const requirement of bundle.requirements.connectors) {
    const credentialId = selections[requirement.id] ?? null;
    if (credentialId === null) {
      if (requirement.credentialRequired) {
        throw new SqliteTemplateValidationError(
          `Select an active credential for ${requirement.connectorId}.`
        );
      }
      result.set(requirement.id, null);
      continue;
    }
    const [credential] = await tx
      .select({ id: credentials.id })
      .from(credentials)
      .where(
        and(
          eq(credentials.id, credentialId),
          eq(credentials.workspaceId, workspaceId),
          eq(credentials.connectorId, requirement.connectorId),
          isNull(credentials.revokedAt)
        )
      )
      .limit(1);
    if (!credential) {
      throw new SqliteTemplateAccessError(
        `The selected ${requirement.connectorId} credential is not active in this workspace.`
      );
    }
    result.set(requirement.id, credential.id);
  }
  return result;
}

async function requireWorkspacePermission(
  db: Pick<SqliteDatabase, 'select'> | SqliteTransaction,
  scope: { readonly userId: string; readonly workspaceId: string },
  permission: 'data.read' | 'schema.manage'
): Promise<void> {
  const [membership] = await db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.userId, scope.userId),
        eq(workspaceMembers.workspaceId, scope.workspaceId)
      )
    )
    .limit(1);
  if (!membership || !hasWorkspacePermission(membership.role, permission)) {
    throw new SqliteTemplateAccessError('Workspace not found.');
  }
}

async function assertWorkspaceCapacityAndNames(
  db: Pick<SqliteDatabase, 'select'> | SqliteTransaction,
  workspaceId: string,
  bundle: TemplateBundle
): Promise<void> {
  const existingTables = await db
    .select({ name: dataTables.name })
    .from(dataTables)
    .where(eq(dataTables.workspaceId, workspaceId));
  const existingWorkflows = await db
    .select({ name: workflows.name })
    .from(workflows)
    .where(eq(workflows.workspaceId, workspaceId));
  const tableNames = new Set(
    existingTables.map((table) => table.name.toLowerCase())
  );
  const workflowNames = new Set(
    existingWorkflows.map((workflow) => workflow.name.toLowerCase())
  );
  if (bundle.tables.some((table) => tableNames.has(table.name.toLowerCase()))) {
    throw new SqliteTemplateConflictError(
      'A template table name already exists in this workspace.'
    );
  }
  if (
    bundle.workflows.some((workflow) =>
      workflowNames.has(workflow.name.toLowerCase())
    )
  ) {
    throw new SqliteTemplateConflictError(
      'A template workflow name already exists in this workspace.'
    );
  }
  const [tableCount] = await db
    .select({ value: sql<number>`count(*)` })
    .from(dataTables)
    .where(eq(dataTables.workspaceId, workspaceId));
  if (
    (tableCount?.value ?? 0) + bundle.tables.length >
    MAXIMUM_WORKSPACE_TABLES
  ) {
    throw new SqliteTemplateValidationError(
      'The template would exceed the workspace table limit.'
    );
  }
}

function parseBundle(input: unknown): TemplateBundle {
  const parsed = templateBundleSchema.safeParse(input);
  if (!parsed.success) {
    throw new SqliteTemplateValidationError(
      parsed.error.issues[0]?.message ?? 'The template bundle is invalid.'
    );
  }
  return parsed.data;
}

function parseStoredTemplateImportResult(
  value: unknown
): SqliteTemplateImportResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('The stored template installation result is invalid.');
  }
  const record = value as Readonly<Record<string, unknown>>;
  if (!record.workflow || typeof record.workflow !== 'object') {
    throw new Error('The stored template workflow result is invalid.');
  }
  const workflow = record.workflow as Readonly<Record<string, unknown>>;
  const createdAt = new Date(String(workflow.createdAt));
  const updatedAt = new Date(String(workflow.updatedAt));
  if (Number.isNaN(createdAt.getTime()) || Number.isNaN(updatedAt.getTime())) {
    throw new Error('The stored template workflow dates are invalid.');
  }
  // SAFETY: This record was written atomically from SqliteTemplateImportResult; the only JSON round-trip changes are workflow dates.
  return {
    ...record,
    workflow: {
      ...workflow,
      createdAt,
      draftGraph: workflowDefinitionRequestSchema.shape.graph.parse(
        workflow.draftGraph
      ),
      updatedAt,
    },
  } as unknown as SqliteTemplateImportResult;
}

async function findTemplateInstallationByRequestDigest(
  db: Pick<SqliteDatabase, 'select'> | SqliteTransaction,
  workspaceId: string,
  requestDigest: string
) {
  const [installation] = await db
    .select({
      requestFingerprint: templateInstallations.requestFingerprint,
      result: templateInstallations.result,
    })
    .from(templateInstallations)
    .where(
      and(
        eq(templateInstallations.workspaceId, workspaceId),
        eq(templateInstallations.requestDigest, requestDigest)
      )
    )
    .limit(1);
  return installation;
}

async function templateInstallationExists(
  db: Pick<SqliteDatabase, 'select'> | SqliteTransaction,
  workspaceId: string,
  templateId: string
): Promise<boolean> {
  const [installation] = await db
    .select({ id: templateInstallations.id })
    .from(templateInstallations)
    .where(
      and(
        eq(templateInstallations.workspaceId, workspaceId),
        eq(templateInstallations.templateId, templateId)
      )
    )
    .limit(1);
  return Boolean(installation);
}

function normalizeCredentialSelections(
  bundle: TemplateBundle,
  selections: SqliteTemplateCredentialSelections
): NormalizedTemplateCredentialSelections {
  const parsedSelections = Object.fromEntries(
    Object.entries(selections).map(([requirementId, selection]) => {
      const parsed = templateCredentialSelectionSchema.safeParse(selection);
      if (!parsed.success) {
        throw new SqliteTemplateValidationError(
          `The credential selection for ${requirementId} must be null or a valid entity ID.`
        );
      }
      return [requirementId, parsed.data];
    })
  );
  return Object.fromEntries(
    bundle.requirements.connectors.map((requirement) => [
      requirement.id,
      parsedSelections[requirement.id] ?? null,
    ])
  );
}

function importRequestFingerprint(
  bundle: TemplateBundle,
  workspaceId: string,
  normalizedSelections: NormalizedTemplateCredentialSelections
): string {
  return createHash('sha256')
    .update('byok-grid:template-import-request:v1\0')
    .update(canonicalJson(bundle))
    .update('\0')
    .update(
      canonicalJson({
        credentialSelections: normalizedSelections,
        templateId: bundle.id,
        workspaceId,
      })
    )
    .digest('hex');
}

function importDigest(
  bundle: TemplateBundle,
  workspaceId: string,
  normalizedSelections: NormalizedTemplateCredentialSelections,
  inspection: InstalledRequirementInspection
): string {
  const connectorIdentities = Object.fromEntries(
    [...inspection.installed.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([requirementId, identity]) => [requirementId, identity])
  );
  return sha256(
    canonicalJson({
      bundle,
      connectorIdentities,
      credentialSelections: normalizedSelections,
      unresolvedRequirements: [...inspection.unresolved].sort(),
      workspaceId,
    })
  );
}

function summarizeBundle(
  bundle: TemplateBundle
): SqliteTemplateResourceSummary {
  return {
    columns: bundle.tables.reduce(
      (sum, table) => sum + table.columns.length,
      0
    ),
    rows: bundle.tables.reduce(
      (sum, table) => sum + (table.rows?.values.length ?? 0),
      0
    ),
    tables: bundle.tables.length,
    views: bundle.views.length,
    workflows: bundle.workflows.length,
  };
}

function allocateBundleIds(bundle: TemplateBundle): Map<string, string> {
  const ids = new Set<string>([bundle.id]);
  for (const requirement of bundle.requirements.connectors)
    ids.add(requirement.id);
  for (const destination of bundle.requirements.optionalDestinations)
    ids.add(destination.id);
  for (const table of bundle.tables) {
    ids.add(table.id);
    for (const column of table.columns) ids.add(column.id);
    for (const row of table.rows?.values ?? []) ids.add(row.id);
  }
  for (const view of bundle.views) ids.add(view.id);
  for (const workflow of bundle.workflows) {
    ids.add(workflow.id);
    for (const node of workflow.graph.nodes) ids.add(node.id);
    for (const edge of workflow.graph.edges) ids.add(edge.id);
  }
  return new Map([...ids].map((id) => [id, randomUUID()]));
}

const templateReferenceFields = new Set([
  'columnId',
  'destinationId',
  'id',
  'requirementId',
  'sourceColumnId',
  'sourceNodeId',
  'tableId',
  'targetColumnId',
  'targetNodeId',
  'viewId',
]);

function rewriteWorkflowGraphForExport(
  graph: WorkflowGraph,
  ids: ReadonlyMap<string, string>
): WorkflowGraph {
  const workflowIds = new Map(ids);
  for (const id of [
    ...graph.nodes.map((node) => node.id),
    ...graph.edges.map((edge) => edge.id),
  ]) {
    workflowIds.set(id, randomUUID());
  }
  return rewriteIds(graph, workflowIds);
}

function rewriteIds<T>(value: T, ids: ReadonlyMap<string, string>): T {
  if (Array.isArray(value)) {
    // SAFETY: Mapping preserves array order and recursively preserves every element's shape.
    return value.map((item) => rewriteIds(item, ids)) as T;
  }
  if (value === null || typeof value !== 'object') return value;
  // SAFETY: The branch above proved this is an object with string-keyed JSON fields.
  const record = value as Readonly<Record<string, unknown>>;
  const literalValue = record.kind === 'literal' || record.type === 'literal';
  // SAFETY: Object keys and non-reference values are unchanged; only declared reference fields are remapped.
  return Object.fromEntries(
    Object.entries(record).map(([key, field]) => {
      if (key === 'value' && literalValue) return [key, field];
      if (typeof field === 'string' && templateReferenceFields.has(key)) {
        return [key, ids.get(field) ?? field];
      }
      return [key, rewriteIds(field, ids)];
    })
  ) as T;
}

function requiredMappedId(
  ids: ReadonlyMap<string, string>,
  id: string
): string {
  const mapped = ids.get(id);
  if (!mapped) throw new Error(`Bundle ID ${id} was not allocated.`);
  return mapped;
}

function position(prefix: string, index: number): string {
  return `${prefix}-${String(index).padStart(6, '0')}-${randomUUID()}`;
}

function importedFlowSummary(
  bundle: TemplateBundle,
  ids: ReadonlyMap<string, string>,
  tables: readonly SqliteTemplateCreatedTableSummary[]
): SqliteTemplateFlowResourceSummary {
  const graph = bundle.workflows.find((workflow) =>
    workflow.graph.nodes.some((node) => node.kind === 'trigger.table_rows')
  )?.graph;
  const trigger = graph?.nodes.find(
    (node) => node.kind === 'trigger.table_rows'
  );
  const tableById = new Map(
    bundle.tables.map((table) => [
      table.id,
      tables.find((created) => created.id === requiredMappedId(ids, table.id)),
    ])
  );
  const filterIds = new Set(
    graph?.nodes
      .filter((node) => node.kind === 'logic.filter')
      .map((node) => node.id) ?? []
  );
  const destinationFor = (handle: 'matched' | 'rejected') => {
    if (!graph) return null;
    const edge = graph.edges.find(
      (candidate) =>
        filterIds.has(candidate.sourceNodeId) &&
        candidate.sourceHandle === handle
    );
    const node = graph.nodes.find(
      (candidate) =>
        candidate.id === edge?.targetNodeId &&
        candidate.kind === 'destination.write_table'
    );
    return node?.kind === 'destination.write_table'
      ? (tableById.get(node.configuration.tableId) ?? null)
      : null;
  };
  const sourceTableId = trigger?.configuration.tableId ?? bundle.tables[0]?.id;
  const source = sourceTableId ? tableById.get(sourceTableId) : undefined;
  if (!source) throw new Error('Template source table was not created.');
  return {
    matched: destinationFor('matched'),
    rejected: destinationFor('rejected'),
    source,
  };
}

function requireEditableValueType(
  value: (typeof columns.$inferSelect)['valueType']
): 'boolean' | 'json' | 'number' | 'text' | 'timestamp' {
  if (value === 'empty') {
    throw new SqliteTemplateValidationError(
      'Empty columns cannot be exported.'
    );
  }
  return value;
}

function requireNonEmptyValueType(
  value: (typeof columns.$inferSelect)['valueType']
): 'boolean' | 'json' | 'number' | 'text' | 'timestamp' {
  return requireEditableValueType(value);
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value)
      .filter(([, field]) => field !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, field]) => `${JSON.stringify(key)}:${canonicalJson(field)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
