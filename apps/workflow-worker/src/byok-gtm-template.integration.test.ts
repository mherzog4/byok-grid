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
  markSqliteCellRunRunning,
  markSqliteCellRunSucceeded,
  migrateSqliteDatabase,
  openSqliteDatabase,
  previewSqliteTemplateImport,
  publishSqliteWorkflow,
  retrySqliteWorkflowStep,
  selectSqliteWorkflowRowBatch,
  setSqliteCellRunFailure,
  webhookDeliveries,
  type SqliteDatabaseHandle,
} from '@byok-grid/db';
import {
  simulateWorkflowGraph,
  templateBundleSchema,
  type CellRunInput,
  type WorkflowSimulationRow,
} from '@byok-grid/domain';
import { parseMasterKey } from '@byok-grid/security';
import { and, eq } from 'drizzle-orm';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { executeClaimedWorkflowStep } from './execute-step';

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
  let masterKey: ReturnType<typeof parseMasterKey>;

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
    masterKey = parseMasterKey(
      'template-84-v1',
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

  it('imports, simulates, retries, records evidence, branches rows, and never writes outbound', async () => {
    const bundle = templateBundleSchema.parse(
      JSON.parse(readFileSync(fixtureUrl, 'utf8'))
    );
    const hunter = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'hunter',
      masterKey,
      name: 'Template Hunter',
      secret: { apiKey: secretSentinel },
      userId,
      workspaceId,
    });
    const openai = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'openai',
      masterKey,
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

    const simulationRows: WorkflowSimulationRow[] = source.rows.map(
      (row, index) => ({
        cells: {
          ...row.cells,
          [normalized.id]: {
            status: 'succeeded',
            value: {
              type: 'text',
              value: index < 2 ? 'MATCH' : 'REJECT',
            },
          },
        },
        rowId: row.id,
        searchQuery: null,
        tableId: source.table.id,
        triggerNodeId: trigger.id,
        viewId: trigger.configuration.viewId,
      })
    );
    const simulation = simulateWorkflowGraph({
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
    const calls = new Map<string, number>();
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
              executeCellRun: (input, retryCount) =>
                executeFakeCellRun(input, retryCount, calls),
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
    expect(storedCellRuns.some((cellRun) => cellRun.attempt === 2)).toBe(true);
    expect([...calls.values()].filter((count) => count === 2)).toHaveLength(1);
    expect([...calls.values()].filter((count) => count === 1)).toHaveLength(7);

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

    async function executeFakeCellRun(
      input: CellRunInput,
      _retryCount: number,
      callCounts: Map<string, number>
    ) {
      const state = await markSqliteCellRunRunning(handle.db, input);
      if (state !== 'ready') return { runId: input.runId, status: state };
      const [record] = await handle.db
        .select({
          actionId: cellRuns.actionId,
          connectorId: cellRuns.connectorId,
          input: cellRuns.input,
        })
        .from(cellRuns)
        .where(
          and(
            eq(cellRuns.id, input.runId),
            eq(cellRuns.workspaceId, input.workspaceId)
          )
        );
      if (!record) throw new Error('The fake cell run was not found.');
      const count = (callCounts.get(input.runId) ?? 0) + 1;
      callCounts.set(input.runId, count);
      const runInput = z.record(z.string(), z.unknown()).parse(record.input);
      if (
        record.connectorId === 'hunter' &&
        runInput.domain === 'northstar.example' &&
        count === 1
      ) {
        await setSqliteCellRunFailure(handle.db, {
          ...input,
          errorCode: 'fake_rate_limit',
          errorMessage: 'Synthetic retryable provider failure.',
          outcome: 'retryable_failure',
          retrying: true,
          verifiedCommunityIdentity: null,
        });
        throw new Error('Synthetic retryable provider failure.');
      }
      if (record.connectorId === 'hunter') {
        const domain = z.string().parse(runInput.domain);
        const output = {
          data: { domain, emails: [] },
          meta: { limit: 1, offset: 0, results: 0 },
        };
        await markSqliteCellRunSucceeded(handle.db, {
          ...input,
          connectorId: 'hunter',
          outcome: 'no_match',
          output,
          value: { type: 'json', value: output },
          verifiedCommunityIdentity: null,
        });
      } else {
        const prompt = String(runInput.prompt ?? '');
        const text =
          prompt.includes('Northstar Ledger') ||
          prompt.includes('Copperline Ops')
            ? 'MATCH'
            : 'REJECT';
        const output = {
          model: 'fake-template-model',
          responseId: `fake-${input.runId}`,
          text,
          usage: { inputTokens: 20, outputTokens: 1, totalTokens: 21 },
        };
        await markSqliteCellRunSucceeded(handle.db, {
          ...input,
          connectorId: 'openai',
          outcome: 'match',
          output,
          value: { type: 'text', value: text },
          verifiedCommunityIdentity: null,
        });
      }
      return { runId: input.runId, status: 'succeeded' as const };
    }
  });
});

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
