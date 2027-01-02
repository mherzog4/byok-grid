import {
  applySqliteTemplateImport,
  cellRuns,
  claimSqliteWorkflowSteps,
  completeSqliteWorkflowStep,
  createSqliteEncryptedCredential,
  createSqliteWorkflowRun,
  getClaimedSqliteWorkflowStepExecution,
  getSqliteGridSnapshot,
  listSqliteWorkflowRuns,
  migrateSqliteDatabase,
  openSqliteDatabase,
  previewSqliteTemplateImport,
  publishSqliteWorkflow,
  retrySqliteWorkflowStep,
  selectSqliteWorkflowRowBatch,
  webhookDeliveries,
  type SqliteDatabaseHandle,
} from '@byok-table/db';
import {
  simulateWorkflowGraph,
  templateBundleSchema,
  type WorkflowSimulationRow,
} from '@byok-table/domain';
import { parseMasterKeyRing } from '@byok-table/security';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { executeSqliteCellRun } from './execute-cell-run';
import { executeClaimedWorkflowStep } from './execute-step';
import { RetryableWorkerTaskError } from './retryable-worker-task-error';

const userId = '84000000-0000-4000-8000-000000009001';
const workspaceId = '84000000-0000-4000-8000-000000009002';
const secretSentinel = 'TEMPLATE_SECRET_SENTINEL_84';
const fixtureUrl = new URL(
  '../../../examples/templates/byok-gtm/template.json',
  import.meta.url
);

describe('BYOK GTM template smoke', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;
  let masterKeys: ReturnType<typeof parseMasterKeyRing>;

  beforeEach(async () => {
    databasePath = join(
      tmpdir(),
      `byok-grid-template-84-${randomUUID()}.sqlite`
    );
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    await migrateSqliteDatabase(handle.db);
    await handle.client.executeMultiple(`
      insert into users (id, email, name)
        values ('${userId}', 'template-84@example.test', 'Template Owner');
      insert into workspaces (id, name, slug)
        values ('${workspaceId}', 'Template 84', 'template-84');
      insert into workspace_members (workspace_id, user_id, role)
        values ('${workspaceId}', '${userId}', 'owner');
    `);
    masterKeys = parseMasterKeyRing(
      'template-84-v1',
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

  it('imports, simulates, retries, records evidence, branches rows, and never writes outbound', async () => {
    const bundle = templateBundleSchema.parse(
      JSON.parse(readFileSync(fixtureUrl, 'utf8'))
    );
    const hunter = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'hunter',
      masterKey: masterKeys.current,
      name: 'Template Hunter',
      secret: { apiKey: secretSentinel },
      userId,
      workspaceId,
    });
    const openai = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'openai',
      masterKey: masterKeys.current,
      name: 'Template OpenAI',
      secret: { apiKey: secretSentinel },
      userId,
      workspaceId,
    });
    const credentialSelections = Object.fromEntries(
      bundle.requirements.connectors.map((requirement) => [
        requirement.id,
        requirement.connectorId === 'hunter' ? hunter.id : openai.id,
      ])
    );

    const preview = await previewSqliteTemplateImport(handle.db, {
      bundle,
      credentialSelections,
      userId,
      workspaceId,
    });
    expect(preview).toMatchObject({
      ready: true,
      resources: { rows: 4, tables: 3, views: 1, workflows: 1 },
    });
    const imported = await applySqliteTemplateImport(handle.db, {
      bundle,
      credentialSelections,
      digest: preview.digest,
      userId,
      workspaceId,
    });
    expect(imported.workflow.state).toBe('draft');
    expect(imported.tables).toHaveLength(3);
    const bundleIds = new Set(collectIds(bundle));
    expect(imported.tables.every((table) => !bundleIds.has(table.id))).toBe(
      true
    );
    expect(
      collectIds(imported.workflow.draftGraph).every((id) => !bundleIds.has(id))
    ).toBe(true);

    const source = await getSqliteGridSnapshot(handle.db, {
      tableId: imported.flow.source.id,
      userId,
      workspaceId,
    });
    expect(source.rows).toHaveLength(4);
    const trigger = imported.workflow.draftGraph.nodes.find(
      (node) => node.kind === 'trigger.table_rows'
    );
    const hunterNode = imported.workflow.draftGraph.nodes.find(
      (node) => node.name === 'Enrich company with Hunter'
    );
    const openAiNode = imported.workflow.draftGraph.nodes.find(
      (node) => node.name === 'Qualify with OpenAI'
    );
    const normalized = source.columns.find(
      (column) => column.name === 'Qualification normalized'
    );
    expect(trigger?.kind).toBe('trigger.table_rows');
    expect(hunterNode?.kind).toBe('action.enrich_column');
    expect(openAiNode?.kind).toBe('action.enrich_column');
    expect(normalized).toBeDefined();
    if (
      trigger?.kind !== 'trigger.table_rows' ||
      hunterNode?.kind !== 'action.enrich_column' ||
      openAiNode?.kind !== 'action.enrich_column' ||
      normalized === undefined
    ) {
      throw new Error('The imported template graph is incomplete.');
    }

    const simulationRows: WorkflowSimulationRow[] = source.rows.map((row) => ({
      cells: row.cells,
      rowId: row.id,
      searchQuery: null,
      tableId: source.table.id,
      triggerNodeId: trigger.id,
      viewId: trigger.configuration.viewId,
    }));
    const formulaColumns = source.columns.flatMap((column) =>
      column.kind === 'formula' &&
      column.formulaConfiguration &&
      column.valueType !== 'empty'
        ? [
            {
              columnId: column.id,
              configuration: column.formulaConfiguration,
              tableId: source.table.id,
              valueType: column.valueType,
            },
          ]
        : []
    );
    expect(simulationRows[0]?.cells[normalized.id]).toBeUndefined();
    const simulation = simulateWorkflowGraph({
      formulaColumns,
      graph: imported.workflow.draftGraph,
      rowsByTriggerId: { [trigger.id]: simulationRows },
      syntheticNodeOutputs: {
        [hunterNode.id]: Object.fromEntries(
          source.rows.map((row) => [
            row.id,
            { type: 'json', value: { synthetic: true } },
          ])
        ),
        [openAiNode.id]: Object.fromEntries(
          source.rows.map((row, index) => [
            row.id,
            { type: 'text', value: index < 2 ? 'MATCH' : 'REJECT' },
          ])
        ),
      },
    });
    const matchedEdge = imported.workflow.draftGraph.edges.find(
      (edge) => edge.sourceHandle === 'matched'
    );
    const rejectedEdge = imported.workflow.draftGraph.edges.find(
      (edge) => edge.sourceHandle === 'rejected'
    );
    if (!matchedEdge || !rejectedEdge) {
      throw new Error('The imported branch routes are missing.');
    }
    expect(simulation.routes[matchedEdge.id]?.rowCount).toBe(2);
    expect(simulation.routes[rejectedEdge.id]?.rowCount).toBe(2);

    const published = await publishSqliteWorkflow(handle.db, {
      expectedRevision: imported.workflow.draftRevision,
      userId,
      workflowId: imported.workflow.id,
      workspaceId,
    });
    const run = await createSqliteWorkflowRun(handle.db, {
      userId,
      workflowId: published.id,
      workspaceId,
    });
    const providerAttempts = new Map<string, number>();
    const fetchImpl = fakeProviderFetch(secretSentinel, providerAttempts);
    let cellRunTail = Promise.resolve();
    const executeRealCellRun = (
      input: Parameters<typeof executeSqliteCellRun>[0],
      retryCount: number
    ) => {
      const execution = cellRunTail.then(() =>
        executeSqliteCellRun(input, retryCount, {
          db: handle.db,
          fetch: fetchImpl,
          masterKeys,
        })
      );
      cellRunTail = execution.then(
        () => undefined,
        () => undefined
      );
      return execution;
    };
    let webhookCalls = 0;
    const logSpies = [
      vi.spyOn(console, 'error').mockImplementation(() => undefined),
      vi.spyOn(console, 'log').mockImplementation(() => undefined),
      vi.spyOn(console, 'warn').mockImplementation(() => undefined),
    ];

    try {
      for (;;) {
        const claimId = randomUUID();
        const [claim] = await claimSqliteWorkflowSteps(handle.db, {
          claimId,
          limit: 1,
          now: new Date(),
          runId: run.id,
          workspaceId,
        });
        if (!claim) break;
        const execution = await getClaimedSqliteWorkflowStepExecution(
          handle.db,
          {
            claimId,
            runId: claim.runId,
            stepId: claim.stepId,
            workspaceId: claim.workspaceId,
          }
        );
        try {
          const result = await executeClaimedWorkflowStep(
            handle.db,
            claim,
            execution,
            {
              executeCellRun: executeRealCellRun,
              executeWebhookDelivery: async () => {
                webhookCalls += 1;
              },
            }
          );
          await completeSqliteWorkflowStep(handle.db, {
            activeOutputHandles: result.activeOutputHandles,
            claimId,
            output: result.output,
            runId: claim.runId,
            stepId: claim.stepId,
            workspaceId: claim.workspaceId,
          });
        } catch (error) {
          if (!(error instanceof RetryableWorkerTaskError)) throw error;
          const failedCellRuns = (
            await handle.db.select().from(cellRuns)
          ).filter((cellRun) => cellRun.status === 'failed');
          expect(failedCellRuns).toEqual([]);
          await retrySqliteWorkflowStep(handle.db, {
            claimId,
            errorCode: 'fake_retry',
            errorMessage:
              error instanceof Error ? error.message : 'Fake retry failure.',
            retryAt: new Date(0),
            runId: claim.runId,
            stepId: claim.stepId,
            workspaceId: claim.workspaceId,
          });
        }
      }
    } finally {
      logSpies.forEach((spy) => spy.mockRestore());
    }

    if (!imported.flow.matched || !imported.flow.rejected) {
      throw new Error('The imported template branch tables are missing.');
    }
    const matched = await selectSqliteWorkflowRowBatch(handle.db, {
      searchQuery: null,
      tableId: imported.flow.matched.id,
      userId,
      viewId: null,
      workspaceId,
    });
    const rejected = await selectSqliteWorkflowRowBatch(handle.db, {
      searchQuery: null,
      tableId: imported.flow.rejected.id,
      userId,
      viewId: null,
      workspaceId,
    });
    expect(matched.rows).toHaveLength(2);
    expect(rejected.rows).toHaveLength(2);
    expect(webhookCalls).toBe(0);
    expect(await handle.db.select().from(webhookDeliveries)).toHaveLength(0);

    const history = await listSqliteWorkflowRuns(handle.db, {
      limit: 5,
      userId,
      workflowId: imported.workflow.id,
      workspaceId,
    });
    expect(history.runs[0]?.status).toBe('succeeded');
    const filterNode = imported.workflow.draftGraph.nodes.find(
      (node) => node.kind === 'logic.filter'
    );
    if (!filterNode) throw new Error('The imported filter node is missing.');
    expect(
      history.runs[0]?.steps.find((step) => step.stepId === hunterNode.id)
        ?.attempt
    ).toBe(2);
    expect(
      history.runs[0]?.steps.find((step) => step.stepId === trigger.id)?.attempt
    ).toBe(1);
    expect(
      history.runs[0]?.steps.find((step) => step.stepId === filterNode.id)
        ?.outputSummary
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ handle: 'matched', rowCount: 2 }),
        expect.objectContaining({ handle: 'rejected', rowCount: 2 }),
      ])
    );

    const storedCellRuns = await handle.db.select().from(cellRuns);
    expect(storedCellRuns).toHaveLength(8);
    expect(storedCellRuns.every((cellRun) => cellRun.evidence !== null)).toBe(
      true
    );
    for (const requirement of bundle.requirements.connectors) {
      expect(
        storedCellRuns
          .filter((cellRun) => cellRun.connectorId === requirement.connectorId)
          .every(
            (cellRun) =>
              cellRun.actionId === requirement.actionId &&
              cellRun.connectorVersion === requirement.connectorVersion &&
              cellRun.manifestSha256 === requirement.manifestSha256 &&
              cellRun.protocolVersion === requirement.protocolVersion
          )
      ).toBe(true);
    }
    expect(storedCellRuns.some((cellRun) => cellRun.attempt === 2)).toBe(true);
    expect(
      storedCellRuns
        .filter((cellRun) => cellRun.connectorId === 'hunter')
        .map((cellRun) => cellRun.evidence?.usage)
    ).toEqual(
      expect.arrayContaining([
        { kind: 'request_attempt_count', providerUnits: 1 },
        { kind: 'request_attempt_count', providerUnits: 2 },
      ])
    );
    expect(
      storedCellRuns
        .filter((cellRun) => cellRun.connectorId === 'openai')
        .every(
          (cellRun) =>
            cellRun.evidence?.usage?.kind === 'token_count' &&
            cellRun.evidence.usage.providerUnits === 21
        )
    ).toBe(true);
    expect(
      [...providerAttempts.values()].filter((count) => count === 2)
    ).toHaveLength(1);
    expect(
      [...providerAttempts.values()].filter((count) => count === 1)
    ).toHaveLength(7);

    const safeArtifacts = JSON.stringify({
      bundle,
      graph: imported.workflow.draftGraph,
      history,
      preview,
      simulation,
      storedCellRuns,
    });
    expect(safeArtifacts).not.toContain(secretSentinel);
    const portableArtifacts = JSON.stringify({
      bundle,
      graph: imported.workflow.draftGraph,
    });
    expect(portableArtifacts).not.toContain(hunter.id);
    expect(portableArtifacts).not.toContain(openai.id);
    expect(readFileSync(fixtureUrl, 'utf8')).not.toContain(secretSentinel);
    expect(logSpies.flatMap((spy) => spy.mock.calls).join('\n')).not.toContain(
      secretSentinel
    );
  }, 30_000);
});

function fakeProviderFetch(
  expectedApiKey: string,
  attempts: Map<string, number>
): typeof globalThis.fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.hostname === 'api.hunter.io') {
      if (url.searchParams.get('api_key') !== expectedApiKey) {
        throw new Error('Hunter did not receive the decrypted credential.');
      }
      const domain = url.searchParams.get('domain') ?? '';
      const key = `hunter:${domain}`;
      const attempt = (attempts.get(key) ?? 0) + 1;
      attempts.set(key, attempt);
      if (domain === 'northstar.example' && attempt === 1) {
        return Response.json(
          { errors: [{ details: 'rate limited' }] },
          { status: 429 }
        );
      }
      return Response.json({
        data: { domain, emails: [] },
        meta: { limit: 1, offset: 0, results: 0 },
      });
    }
    if (url.hostname === 'api.openai.com') {
      if (request.headers.get('authorization') !== `Bearer ${expectedApiKey}`) {
        throw new Error('OpenAI did not receive the decrypted credential.');
      }
      const body = JSON.parse(await request.text()) as {
        input?: unknown;
        model?: unknown;
      };
      const prompt = String(body.input ?? '');
      const company = [
        'Northstar Ledger',
        'Copperline Ops',
        'Juniper Street Bakery',
        'Open Harbor Foundation',
      ].find((name) => prompt.includes(name));
      const key = `openai:${company ?? 'unknown'}`;
      attempts.set(key, (attempts.get(key) ?? 0) + 1);
      const text =
        company === 'Northstar Ledger' || company === 'Copperline Ops'
          ? 'MATCH'
          : 'REJECT';
      return Response.json({
        id: `response-${company ?? 'unknown'}`,
        model: String(body.model ?? 'gpt-5.6-luna'),
        output: [
          {
            content: [{ text, type: 'output_text' }],
            type: 'message',
          },
        ],
        usage: { input_tokens: 20, output_tokens: 1, total_tokens: 21 },
      });
    }
    throw new Error(`Unexpected provider host ${url.hostname}.`);
  };
}

function collectIds(value: unknown): string[] {
  const ids: string[] = [];
  visit(value);
  return ids;

  function visit(current: unknown): void {
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    if (current === null || typeof current !== 'object') return;
    for (const [key, child] of Object.entries(current)) {
      if (key === 'id' && typeof child === 'string') ids.push(child);
      visit(child);
    }
  }
}
