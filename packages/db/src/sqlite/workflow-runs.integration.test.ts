import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq, isNull } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openSqliteDatabase, type SqliteDatabaseHandle } from './client';
import { migrateSqliteDatabase } from './migrate';
import { claimSqliteOutboxEvents } from './outbox';
import {
  createSqliteWorkflowRun,
  claimSqliteWorkflowSteps,
  completeSqliteWorkflowStep,
  failSqliteWorkflowStep,
  getClaimedSqliteWorkflowStepExecution,
  getSqliteWorkflowRunClaimState,
  listSqliteWorkflowRuns,
  retrySqliteWorkflowStep,
  SqliteWorkflowRunConflictError,
  SqliteWorkflowRunValidationError,
  SqliteWorkflowStepClaimLostError,
} from './workflow-runs';
import { outboxEvents, workflowRuns, workflowStepRuns } from './schema';
import { createSqliteWorkflow, publishSqliteWorkflow } from './workflows';

const userId = '00000000-0000-4000-8000-000000000001';
const workspaceId = '00000000-0000-4000-8000-000000000002';
const triggerId = '00000000-0000-4000-8000-000000000011';
const filterId = '00000000-0000-4000-8000-000000000012';
const matchedId = '00000000-0000-4000-8000-000000000013';
const rejectedId = '00000000-0000-4000-8000-000000000014';
const alsoRejectedId = '00000000-0000-4000-8000-000000000015';
const projectionTriggerId = '00000000-0000-4000-8000-000000000021';
const projectionEnrichmentId = '00000000-0000-4000-8000-000000000022';
const projectionFilterId = '00000000-0000-4000-8000-000000000023';
const projectionWebhookId = '00000000-0000-4000-8000-000000000024';
const projectionWriteId = '00000000-0000-4000-8000-000000000025';
const projectionTableId = '00000000-0000-4000-8000-000000000201';
const start = new Date('2030-01-01T12:00:00.000Z');

describe('SQLite workflow run engine', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;
  let workflowId: string;

  beforeEach(async () => {
    databasePath = join(
      tmpdir(),
      `byok-grid-workflow-runs-${randomUUID()}.sqlite`
    );
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    await migrateSqliteDatabase(handle.db);
    await handle.client.executeMultiple(`
      insert into users (id, email, name)
        values ('${userId}', 'workflow-runs@example.test', 'Run Owner');
      insert into workspaces (id, name, slug)
        values ('${workspaceId}', 'Workflow Runs', 'workflow-runs');
      insert into workspace_members (workspace_id, user_id, role)
        values ('${workspaceId}', '${userId}', 'owner');
      insert into data_tables (id, workspace_id, name) values
        ('${projectionTableId}', '${workspaceId}', 'Source'),
        ('00000000-0000-4000-8000-000000000206', '${workspaceId}', 'Target');
      insert into credentials (id, workspace_id, name, connector_id, encrypted_value)
        values ('00000000-0000-4000-8000-000000000290', '${workspaceId}', 'Signing', 'webhook', '{}');
      insert into columns (id, workspace_id, table_id, name, kind, value_type, position, configuration) values
        ('00000000-0000-4000-8000-000000000202', '${workspaceId}', '${projectionTableId}', 'Enrichment', 'connector', 'json', 'a0', '{}'),
        ('00000000-0000-4000-8000-000000000204', '${workspaceId}', '${projectionTableId}', 'Source value', 'input', 'text', 'a1', '{}'),
        ('00000000-0000-4000-8000-000000000205', '${workspaceId}', '00000000-0000-4000-8000-000000000206', 'Target value', 'input', 'text', 'a0', '{}');
      insert into webhook_destinations (id, workspace_id, table_id, created_by_user_id, name, endpoint_url, signing_credential_id) values
        ('00000000-0000-4000-8000-000000000202', '${workspaceId}', '${projectionTableId}', '${userId}', 'Matched', 'https://example.test/matched', '00000000-0000-4000-8000-000000000290'),
        ('00000000-0000-4000-8000-000000000203', '${workspaceId}', '${projectionTableId}', '${userId}', 'Rejected', 'https://example.test/rejected', '00000000-0000-4000-8000-000000000290'),
        ('00000000-0000-4000-8000-000000000204', '${workspaceId}', '${projectionTableId}', '${userId}', 'Backup', 'https://example.test/backup', '00000000-0000-4000-8000-000000000290');
    `);
    const workflow = await createSqliteWorkflow(handle.db, {
      graph: branchingGraph(),
      name: 'Branching workflow',
      userId,
      workspaceId,
    });
    workflowId = workflow.id;
    await publishSqliteWorkflow(handle.db, {
      expectedRevision: workflow.draftRevision,
      userId,
      workflowId,
      workspaceId,
    });
  });

  afterEach(() => {
    handle.close();
    for (const suffix of ['', '-shm', '-wal']) {
      rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });

  it('leases steps once, honors retry delay, and skips an inactive branch', async () => {
    const run = await createSqliteWorkflowRun(handle.db, {
      runInput: { requestedFrom: 'editor' },
      userId,
      workflowId,
      workspaceId,
    });
    expect(run).toMatchObject({ status: 'queued', workflowVersion: 1 });
    const [dispatch] = await handle.db
      .select()
      .from(outboxEvents)
      .where(eq(outboxEvents.aggregateId, run.id));
    expect(dispatch).toMatchObject({
      aggregateType: 'workflow_run',
      eventType: 'workflow.run_requested',
      payload: { runId: run.id, workspaceId },
      publishedAt: null,
    });
    await handle.db
      .update(outboxEvents)
      .set({ publishedAt: start })
      .where(eq(outboxEvents.id, dispatch!.id));

    const [left, right] = await Promise.all([
      claimSqliteWorkflowSteps(handle.db, {
        claimId: 'worker-left',
        limit: 1,
        now: start,
      }),
      claimSqliteWorkflowSteps(handle.db, {
        claimId: 'worker-right',
        limit: 1,
        now: start,
      }),
    ]);
    const [trigger] = [...left, ...right];
    expect([...left, ...right]).toHaveLength(1);
    expect(trigger).toMatchObject({ attempt: 1, stepId: triggerId });
    const triggerClaimId = left.length === 1 ? 'worker-left' : 'worker-right';
    await expect(
      getClaimedSqliteWorkflowStepExecution(handle.db, {
        claimId: 'stale-worker',
        runId: run.id,
        stepId: triggerId,
        workspaceId,
      })
    ).rejects.toBeInstanceOf(SqliteWorkflowStepClaimLostError);
    expect(
      await getClaimedSqliteWorkflowStepExecution(handle.db, {
        claimId: triggerClaimId,
        runId: run.id,
        stepId: triggerId,
        workspaceId,
      })
    ).toMatchObject({
      inbound: [],
      requestedByUserId: userId,
      runInput: { requestedFrom: 'editor' },
      step: { kind: 'trigger.table_rows', stepId: triggerId },
    });
    await expect(
      completeSqliteWorkflowStep(handle.db, {
        activeOutputHandles: ['rows'],
        claimId: 'stale-worker',
        runId: run.id,
        stepId: triggerId,
        workspaceId,
      })
    ).rejects.toBeInstanceOf(SqliteWorkflowRunConflictError);
    expect(
      await completeSqliteWorkflowStep(handle.db, {
        activeOutputHandles: ['rows'],
        claimId: triggerClaimId,
        output: { selectedRows: 4 },
        runId: run.id,
        stepId: triggerId,
        workspaceId,
        now: start,
      })
    ).toBe('running');

    const [filter] = await claimSqliteWorkflowSteps(handle.db, {
      claimId: 'filter-worker',
      now: start,
      runId: run.id,
      workspaceId,
    });
    expect(filter).toMatchObject({ attempt: 1, stepId: filterId });
    expect(
      await getClaimedSqliteWorkflowStepExecution(handle.db, {
        claimId: 'filter-worker',
        runId: run.id,
        stepId: filterId,
        workspaceId,
      })
    ).toMatchObject({
      inbound: [
        {
          output: { selectedRows: 4 },
          sourceHandle: 'rows',
          sourceStepId: triggerId,
          targetHandle: 'rows',
        },
      ],
      step: { kind: 'logic.filter', stepId: filterId },
    });
    const retryAt = new Date(start.getTime() + 60_000);
    await retrySqliteWorkflowStep(handle.db, {
      claimId: 'filter-worker',
      errorCode: 'temporary_failure',
      errorMessage: 'Temporary\nfilter failure',
      retryAt,
      runId: run.id,
      stepId: filterId,
      workspaceId,
    });
    const pendingWake = await handle.db
      .select()
      .from(outboxEvents)
      .where(
        and(
          eq(outboxEvents.aggregateId, run.id),
          isNull(outboxEvents.publishedAt)
        )
      );
    expect(pendingWake).toEqual([
      expect.objectContaining({
        dispatchNextAttemptAt: retryAt,
        eventType: 'workflow.run_requested',
      }),
    ]);
    expect(
      await claimSqliteOutboxEvents(handle.db, {
        claimId: 'early-wake-dispatcher',
        eventTypes: ['workflow.run_requested'],
        now: new Date(retryAt.getTime() - 1),
      })
    ).toEqual([]);
    expect(
      await claimSqliteOutboxEvents(handle.db, {
        claimId: 'wake-dispatcher',
        eventTypes: ['workflow.run_requested'],
        now: retryAt,
      })
    ).toEqual([
      expect.objectContaining({
        aggregateId: run.id,
        eventType: 'workflow.run_requested',
      }),
    ]);
    expect(
      await claimSqliteWorkflowSteps(handle.db, {
        claimId: 'early-worker',
        now: new Date(retryAt.getTime() - 1),
      })
    ).toEqual([]);
    expect(
      await getSqliteWorkflowRunClaimState(handle.db, {
        now: new Date(retryAt.getTime() - 1),
        runId: run.id,
        workspaceId,
      })
    ).toEqual({ nextClaimAt: retryAt, status: 'pending' });
    expect(
      await claimSqliteWorkflowSteps(handle.db, {
        claimId: 'filter-retry-worker',
        now: retryAt,
      })
    ).toEqual([expect.objectContaining({ attempt: 2, stepId: filterId })]);
    await completeSqliteWorkflowStep(handle.db, {
      activeOutputHandles: ['matched'],
      claimId: 'filter-retry-worker',
      output: { matchedRows: 3, rejectedRows: 1 },
      runId: run.id,
      stepId: filterId,
      workspaceId,
      now: retryAt,
    });

    const [destination] = await claimSqliteWorkflowSteps(handle.db, {
      claimId: 'destination-worker',
      now: retryAt,
    });
    expect(destination).toMatchObject({ stepId: matchedId });
    expect(
      await completeSqliteWorkflowStep(handle.db, {
        activeOutputHandles: [],
        claimId: 'destination-worker',
        output: { deliveries: 3 },
        runId: run.id,
        stepId: matchedId,
        workspaceId,
        now: retryAt,
      })
    ).toBe('succeeded');

    const steps = await handle.db
      .select({
        attempt: workflowStepRuns.attempt,
        status: workflowStepRuns.status,
        stepId: workflowStepRuns.stepId,
      })
      .from(workflowStepRuns)
      .where(eq(workflowStepRuns.runId, run.id));
    expect(new Map(steps.map((step) => [step.stepId, step]))).toMatchObject(
      new Map([
        [triggerId, { attempt: 1, status: 'succeeded', stepId: triggerId }],
        [filterId, { attempt: 2, status: 'succeeded', stepId: filterId }],
        [matchedId, { attempt: 1, status: 'succeeded', stepId: matchedId }],
        [rejectedId, { attempt: 0, status: 'skipped', stepId: rejectedId }],
        [
          alsoRejectedId,
          { attempt: 0, status: 'skipped', stepId: alsoRejectedId },
        ],
      ])
    );
    const [storedRun] = await handle.db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.id, run.id));
    expect(storedRun).toMatchObject({ status: 'succeeded' });
  });

  it('projects bounded row summaries and destination counts without exposing raw output', async () => {
    const workflow = await createSqliteWorkflow(handle.db, {
      graph: projectionGraph(),
      name: 'Projection workflow',
      userId,
      workspaceId,
    });
    await publishSqliteWorkflow(handle.db, {
      expectedRevision: workflow.draftRevision,
      userId,
      workflowId: workflow.id,
      workspaceId,
    });
    const run = await createSqliteWorkflowRun(handle.db, {
      userId,
      workflowId: workflow.id,
      workspaceId,
    });
    const rows = Array.from({ length: 7 }, (_, index) => ({
      rowId: `00000000-0000-4000-8000-${(index + 301)
        .toString()
        .padStart(12, '0')}`,
      tableId: projectionTableId,
    }));
    const batch = { rows, schemaVersion: 1 as const };
    const outputs = [
      [projectionTriggerId, { rows: batch }],
      [
        projectionEnrichmentId,
        { enrichedRows: 7, providerPayload: 'never return this', rows: batch },
      ],
      [
        projectionFilterId,
        {
          matched: { rows: rows.slice(0, 6), schemaVersion: 1 },
          rejected: { rows: rows.slice(6), schemaVersion: 1 },
        },
      ],
      [
        projectionWebhookId,
        { deliveredRows: 6, destinationId: 'private destination' },
      ],
      [projectionWriteId, { tableId: 'private table', writtenRows: 1 }],
    ] as const;
    for (const [stepId, output] of outputs) {
      await handle.db
        .update(workflowStepRuns)
        .set({ output })
        .where(
          and(
            eq(workflowStepRuns.runId, run.id),
            eq(workflowStepRuns.stepId, stepId)
          )
        );
    }
    await handle.db
      .update(workflowStepRuns)
      .set({
        attempt: 2,
        errorCode: 'temporary_failure',
        errorMessage: 'A bounded error remains visible.',
      })
      .where(
        and(
          eq(workflowStepRuns.runId, run.id),
          eq(workflowStepRuns.stepId, projectionFilterId)
        )
      );

    const {
      runs: [history],
    } = await listSqliteWorkflowRuns(handle.db, {
      userId,
      workflowId: workflow.id,
      workspaceId,
    });
    expect(history).toBeDefined();
    const steps = new Map(history?.steps.map((step) => [step.stepId, step]));
    const gridContext = {
      searchQuery: null,
      tableId: projectionTableId,
      triggerNodeId: projectionTriggerId,
      viewId: null,
    };
    expect(steps.get(projectionTriggerId)?.outputSummary).toEqual([
      {
        gridContext,
        handle: 'rows',
        rowCount: 7,
        sampleRows: rows.slice(0, 5),
        truncated: true,
      },
    ]);
    expect(steps.get(projectionEnrichmentId)?.outputSummary).toEqual([
      {
        gridContext,
        handle: 'rows',
        rowCount: 7,
        sampleRows: rows.slice(0, 5),
        truncated: true,
      },
    ]);
    expect(steps.get(projectionFilterId)).toMatchObject({
      attempt: 2,
      destinationRowCount: null,
      errorCode: 'temporary_failure',
      errorMessage: 'A bounded error remains visible.',
      outputSummary: [
        {
          gridContext,
          handle: 'matched',
          rowCount: 6,
          sampleRows: rows.slice(0, 5),
          truncated: true,
        },
        {
          gridContext,
          handle: 'rejected',
          rowCount: 1,
          sampleRows: rows.slice(6),
          truncated: false,
        },
      ],
    });
    expect(steps.get(projectionWebhookId)).toMatchObject({
      destinationRowCount: 6,
      outputSummary: [],
    });
    expect(steps.get(projectionWriteId)).toMatchObject({
      destinationRowCount: 1,
      outputSummary: [],
    });
    expect(JSON.stringify(history)).not.toContain('never return this');
    expect(JSON.stringify(history)).not.toContain('private destination');
    expect(JSON.stringify(history)).not.toContain('private table');
    expect(steps.get(projectionTriggerId)).not.toHaveProperty('output');

    await handle.db
      .update(workflowStepRuns)
      .set({ output: { legacyRows: rows, raw: 'still private' } })
      .where(
        and(
          eq(workflowStepRuns.runId, run.id),
          eq(workflowStepRuns.stepId, projectionTriggerId)
        )
      );
    const {
      runs: [legacyHistory],
    } = await listSqliteWorkflowRuns(handle.db, {
      userId,
      workflowId: workflow.id,
      workspaceId,
    });
    expect(
      legacyHistory?.steps.find((step) => step.stepId === projectionTriggerId)
        ?.outputSummary
    ).toEqual([]);
    expect(JSON.stringify(legacyHistory)).not.toContain('still private');
  });

  it('paginates newest-first without duplicates and scopes cursors to the tenant workflow', async () => {
    const created = await Promise.all(
      Array.from({ length: 4 }, () =>
        createSqliteWorkflowRun(handle.db, {
          userId,
          workflowId,
          workspaceId,
        })
      )
    );
    for (const run of created) {
      await handle.db
        .update(workflowRuns)
        .set({ createdAt: start })
        .where(eq(workflowRuns.id, run.id));
    }
    const expectedIds = created
      .map((run) => run.id)
      .sort()
      .reverse();

    const first = await listSqliteWorkflowRuns(handle.db, {
      limit: 2,
      userId,
      workflowId,
      workspaceId,
    });
    expect(first.runs.map((run) => run.id)).toEqual(expectedIds.slice(0, 2));
    expect(first.nextCursor).toBeTypeOf('string');

    const second = await listSqliteWorkflowRuns(handle.db, {
      cursor: first.nextCursor,
      limit: 2,
      userId,
      workflowId,
      workspaceId,
    });
    expect(second.runs.map((run) => run.id)).toEqual(expectedIds.slice(2));
    expect(second.nextCursor).toBeNull();
    expect(
      new Set([...first.runs, ...second.runs].map((run) => run.id)).size
    ).toBe(4);

    const otherWorkspaceId = '00000000-0000-4000-8000-000000000099';
    const otherTableId = '00000000-0000-4000-8000-000000000301';
    const otherDestinationIds: readonly [string, string, string] = [
      '00000000-0000-4000-8000-000000000302',
      '00000000-0000-4000-8000-000000000303',
      '00000000-0000-4000-8000-000000000304',
    ];
    await handle.client.executeMultiple(`
      insert into workspaces (id, name, slug)
        values ('${otherWorkspaceId}', 'Other Workflow Runs', 'other-workflow-runs');
      insert into workspace_members (workspace_id, user_id, role)
        values ('${otherWorkspaceId}', '${userId}', 'owner');
      insert into data_tables (id, workspace_id, name)
        values ('${otherTableId}', '${otherWorkspaceId}', 'Other source');
      insert into credentials (id, workspace_id, name, connector_id, encrypted_value)
        values ('00000000-0000-4000-8000-000000000390', '${otherWorkspaceId}', 'Other signing', 'webhook', '{}');
      insert into webhook_destinations (id, workspace_id, table_id, created_by_user_id, name, endpoint_url, signing_credential_id) values
        ('${otherDestinationIds[0]}', '${otherWorkspaceId}', '${otherTableId}', '${userId}', 'Other matched', 'https://example.test/other-matched', '00000000-0000-4000-8000-000000000390'),
        ('${otherDestinationIds[1]}', '${otherWorkspaceId}', '${otherTableId}', '${userId}', 'Other rejected', 'https://example.test/other-rejected', '00000000-0000-4000-8000-000000000390'),
        ('${otherDestinationIds[2]}', '${otherWorkspaceId}', '${otherTableId}', '${userId}', 'Other backup', 'https://example.test/other-backup', '00000000-0000-4000-8000-000000000390');
    `);
    const otherWorkflow = await createSqliteWorkflow(handle.db, {
      graph: branchingGraph({
        destinationIds: otherDestinationIds,
        tableId: otherTableId,
      }),
      name: 'Other workflow',
      userId,
      workspaceId: otherWorkspaceId,
    });
    await publishSqliteWorkflow(handle.db, {
      expectedRevision: otherWorkflow.draftRevision,
      userId,
      workflowId: otherWorkflow.id,
      workspaceId: otherWorkspaceId,
    });
    await expect(
      listSqliteWorkflowRuns(handle.db, {
        cursor: first.nextCursor,
        userId,
        workflowId: otherWorkflow.id,
        workspaceId: otherWorkspaceId,
      })
    ).rejects.toBeInstanceOf(SqliteWorkflowRunValidationError);
  });

  it('rejects an illegal completion transition before writing any run rows', async () => {
    const run = await createSqliteWorkflowRun(handle.db, {
      userId,
      workflowId,
      workspaceId,
    });
    await claimSqliteWorkflowSteps(handle.db, {
      claimId: 'trigger-worker',
      limit: 1,
      now: start,
      runId: run.id,
      workspaceId,
    });
    await completeSqliteWorkflowStep(handle.db, {
      activeOutputHandles: ['rows'],
      claimId: 'trigger-worker',
      runId: run.id,
      stepId: triggerId,
      workspaceId,
      now: start,
    });
    await claimSqliteWorkflowSteps(handle.db, {
      claimId: 'filter-worker',
      limit: 1,
      now: start,
      runId: run.id,
      workspaceId,
    });

    await handle.db
      .update(workflowStepRuns)
      .set({ status: 'ready' })
      .where(
        and(
          eq(workflowStepRuns.runId, run.id),
          eq(workflowStepRuns.stepId, matchedId)
        )
      );
    const beforeSteps = await handle.db
      .select()
      .from(workflowStepRuns)
      .where(eq(workflowStepRuns.runId, run.id))
      .orderBy(workflowStepRuns.stepId);
    const [beforeRun] = await handle.db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.id, run.id));
    expect(
      beforeSteps.map(({ status, stepId }) => ({ status, stepId }))
    ).toEqual([
      { status: 'succeeded', stepId: triggerId },
      { status: 'running', stepId: filterId },
      { status: 'ready', stepId: matchedId },
      { status: 'blocked', stepId: rejectedId },
      { status: 'blocked', stepId: alsoRejectedId },
    ]);

    await expect(
      completeSqliteWorkflowStep(handle.db, {
        activeOutputHandles: ['matched'],
        claimId: 'filter-worker',
        output: { matchedRows: 3 },
        runId: run.id,
        stepId: filterId,
        workspaceId,
        now: new Date(start.getTime() + 1_000),
      })
    ).rejects.toBeInstanceOf(SqliteWorkflowRunConflictError);

    expect(
      await handle.db
        .select()
        .from(workflowStepRuns)
        .where(eq(workflowStepRuns.runId, run.id))
        .orderBy(workflowStepRuns.stepId)
    ).toEqual(beforeSteps);
    expect(
      await handle.db
        .select()
        .from(workflowRuns)
        .where(eq(workflowRuns.id, run.id))
        .then((rows) => rows[0])
    ).toEqual(beforeRun);
  });

  it('cancels ready and running siblings when a step fails', async () => {
    const run = await createSqliteWorkflowRun(handle.db, {
      userId,
      workflowId,
      workspaceId,
    });
    await claimSqliteWorkflowSteps(handle.db, {
      claimId: 'trigger-worker',
      limit: 1,
      now: start,
    });
    await completeSqliteWorkflowStep(handle.db, {
      activeOutputHandles: ['rows'],
      claimId: 'trigger-worker',
      runId: run.id,
      stepId: triggerId,
      workspaceId,
      now: start,
    });
    await claimSqliteWorkflowSteps(handle.db, {
      claimId: 'filter-worker',
      limit: 1,
      now: start,
    });
    await completeSqliteWorkflowStep(handle.db, {
      activeOutputHandles: ['matched', 'rejected'],
      claimId: 'filter-worker',
      runId: run.id,
      stepId: filterId,
      workspaceId,
      now: start,
    });
    expect(
      await claimSqliteWorkflowSteps(handle.db, {
        claimId: 'failed-destination-worker',
        limit: 1,
        now: start,
      })
    ).toEqual([expect.objectContaining({ stepId: matchedId })]);
    expect(
      await claimSqliteWorkflowSteps(handle.db, {
        claimId: 'sibling-destination-worker',
        limit: 1,
        now: start,
      })
    ).toEqual([expect.objectContaining({ stepId: rejectedId })]);

    await failSqliteWorkflowStep(handle.db, {
      claimId: 'failed-destination-worker',
      errorCode: 'destination_failed',
      errorMessage: 'The destination failed.',
      now: start,
      runId: run.id,
      stepId: matchedId,
      workspaceId,
    });

    const siblings = await handle.db
      .select({
        claimId: workflowStepRuns.claimId,
        status: workflowStepRuns.status,
        stepId: workflowStepRuns.stepId,
      })
      .from(workflowStepRuns)
      .where(eq(workflowStepRuns.runId, run.id));
    expect(siblings.find((step) => step.stepId === rejectedId)).toEqual({
      claimId: null,
      status: 'cancelled',
      stepId: rejectedId,
    });
    expect(siblings.find((step) => step.stepId === alsoRejectedId)).toEqual({
      claimId: null,
      status: 'cancelled',
      stepId: alsoRejectedId,
    });
  });

  it('recovers stale leases without allowing stale claims to write', async () => {
    const run = await createSqliteWorkflowRun(handle.db, {
      userId,
      workflowId,
      workspaceId,
    });
    await claimSqliteWorkflowSteps(handle.db, {
      claimId: 'crashed-worker',
      leaseSeconds: 30,
      now: start,
    });
    expect(
      await claimSqliteWorkflowSteps(handle.db, {
        claimId: 'early-recovery',
        leaseSeconds: 30,
        now: new Date(start.getTime() + 30_000),
      })
    ).toEqual([]);
    expect(
      await claimSqliteWorkflowSteps(handle.db, {
        claimId: 'recovery-worker',
        leaseSeconds: 30,
        now: new Date(start.getTime() + 30_001),
      })
    ).toEqual([expect.objectContaining({ attempt: 2, stepId: triggerId })]);

    await expect(
      retrySqliteWorkflowStep(handle.db, {
        claimId: 'crashed-worker',
        errorCode: 'stale_retry',
        errorMessage: 'A stale worker cannot schedule a retry.',
        retryAt: new Date(start.getTime() + 31_000),
        runId: run.id,
        stepId: triggerId,
        workspaceId,
      })
    ).rejects.toBeInstanceOf(SqliteWorkflowRunConflictError);
    await expect(
      failSqliteWorkflowStep(handle.db, {
        claimId: 'crashed-worker',
        errorCode: 'stale_failure',
        errorMessage: 'A stale worker cannot fail the run.',
        runId: run.id,
        stepId: triggerId,
        workspaceId,
      })
    ).rejects.toBeInstanceOf(SqliteWorkflowRunConflictError);
    const [replacementClaim] = await handle.db
      .select({
        claimId: workflowStepRuns.claimId,
        status: workflowStepRuns.status,
      })
      .from(workflowStepRuns)
      .where(
        and(
          eq(workflowStepRuns.runId, run.id),
          eq(workflowStepRuns.stepId, triggerId)
        )
      );
    expect(replacementClaim).toEqual({
      claimId: 'recovery-worker',
      status: 'running',
    });
    expect(
      await getSqliteWorkflowRunClaimState(handle.db, {
        leaseSeconds: 30,
        now: new Date(start.getTime() + 30_001),
        runId: run.id,
        workspaceId,
      })
    ).toEqual({
      nextClaimAt: new Date(start.getTime() + 60_002),
      status: 'pending',
    });

    await failSqliteWorkflowStep(handle.db, {
      claimId: 'recovery-worker',
      errorCode: 'connector_failed',
      errorMessage: 'Provider\nrejected the request',
      now: new Date(start.getTime() + 31_000),
      runId: run.id,
      stepId: triggerId,
      workspaceId,
    });
    const [storedRun, steps] = await Promise.all([
      handle.db
        .select()
        .from(workflowRuns)
        .where(eq(workflowRuns.id, run.id))
        .then((records) => records[0]),
      handle.db
        .select()
        .from(workflowStepRuns)
        .where(
          and(
            eq(workflowStepRuns.runId, run.id),
            eq(workflowStepRuns.workspaceId, workspaceId)
          )
        ),
    ]);
    expect(storedRun).toMatchObject({
      errorCode: 'connector_failed',
      errorMessage: 'Provider rejected the request',
      status: 'failed',
    });
    expect(steps.find((step) => step.stepId === triggerId)?.status).toBe(
      'failed'
    );
    expect(
      steps
        .filter((step) => step.stepId !== triggerId)
        .every((step) => step.status === 'cancelled')
    ).toBe(true);
  });
});

function projectionGraph() {
  return {
    edges: [
      {
        id: '00000000-0000-4000-8000-000000000111',
        sourceHandle: 'rows',
        sourceNodeId: projectionTriggerId,
        targetHandle: 'rows',
        targetNodeId: projectionEnrichmentId,
      },
      {
        id: '00000000-0000-4000-8000-000000000112',
        sourceHandle: 'rows',
        sourceNodeId: projectionEnrichmentId,
        targetHandle: 'rows',
        targetNodeId: projectionFilterId,
      },
      {
        id: '00000000-0000-4000-8000-000000000113',
        sourceHandle: 'matched',
        sourceNodeId: projectionFilterId,
        targetHandle: 'rows',
        targetNodeId: projectionWebhookId,
      },
      {
        id: '00000000-0000-4000-8000-000000000114',
        sourceHandle: 'rejected',
        sourceNodeId: projectionFilterId,
        targetHandle: 'rows',
        targetNodeId: projectionWriteId,
      },
    ],
    nodes: [
      {
        configuration: {
          searchQuery: null,
          tableId: projectionTableId,
          viewId: null,
        },
        id: projectionTriggerId,
        kind: 'trigger.table_rows',
        name: 'Rows',
        position: { x: 0, y: 0 },
      },
      {
        configuration: {
          columnId: '00000000-0000-4000-8000-000000000202',
          mode: 'pending',
        },
        id: projectionEnrichmentId,
        kind: 'action.enrich_column',
        name: 'Enrich',
        position: { x: 250, y: 0 },
      },
      {
        configuration: { filterTree: { children: [], combinator: 'and' } },
        id: projectionFilterId,
        kind: 'logic.filter',
        name: 'Filter',
        position: { x: 500, y: 0 },
      },
      {
        configuration: {
          destinationId: '00000000-0000-4000-8000-000000000203',
        },
        id: projectionWebhookId,
        kind: 'destination.send_webhook',
        name: 'Send',
        position: { x: 750, y: -100 },
      },
      {
        configuration: {
          columnMappings: [
            {
              sourceColumnId: '00000000-0000-4000-8000-000000000204',
              targetColumnId: '00000000-0000-4000-8000-000000000205',
            },
          ],
          tableId: '00000000-0000-4000-8000-000000000206',
        },
        id: projectionWriteId,
        kind: 'destination.write_table',
        name: 'Write',
        position: { x: 750, y: 100 },
      },
    ],
    schemaVersion: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

function branchingGraph(
  resources: {
    destinationIds: readonly [string, string, string];
    tableId: string;
  } = {
    destinationIds: [
      '00000000-0000-4000-8000-000000000202',
      '00000000-0000-4000-8000-000000000203',
      '00000000-0000-4000-8000-000000000204',
    ],
    tableId: projectionTableId,
  }
) {
  return {
    edges: [
      {
        id: '00000000-0000-4000-8000-000000000101',
        sourceHandle: 'rows',
        sourceNodeId: triggerId,
        targetHandle: 'rows',
        targetNodeId: filterId,
      },
      {
        id: '00000000-0000-4000-8000-000000000102',
        sourceHandle: 'matched',
        sourceNodeId: filterId,
        targetHandle: 'rows',
        targetNodeId: matchedId,
      },
      {
        id: '00000000-0000-4000-8000-000000000103',
        sourceHandle: 'rejected',
        sourceNodeId: filterId,
        targetHandle: 'rows',
        targetNodeId: rejectedId,
      },
      {
        id: '00000000-0000-4000-8000-000000000104',
        sourceHandle: 'rejected',
        sourceNodeId: filterId,
        targetHandle: 'rows',
        targetNodeId: alsoRejectedId,
      },
    ],
    nodes: [
      {
        configuration: {
          searchQuery: null,
          tableId: resources.tableId,
          viewId: null,
        },
        id: triggerId,
        kind: 'trigger.table_rows',
        name: 'Rows',
        position: { x: 0, y: 0 },
      },
      {
        configuration: {
          filterTree: { children: [], combinator: 'and' },
        },
        id: filterId,
        kind: 'logic.filter',
        name: 'Qualified?',
        position: { x: 300, y: 0 },
      },
      {
        configuration: {
          destinationId: resources.destinationIds[0],
        },
        id: matchedId,
        kind: 'destination.send_webhook',
        name: 'Send matched',
        position: { x: 600, y: -150 },
      },
      {
        configuration: {
          destinationId: resources.destinationIds[1],
        },
        id: rejectedId,
        kind: 'destination.send_webhook',
        name: 'Send rejected',
        position: { x: 600, y: 150 },
      },
      {
        configuration: {
          destinationId: resources.destinationIds[2],
        },
        id: alsoRejectedId,
        kind: 'destination.send_webhook',
        name: 'Send rejected backup',
        position: { x: 600, y: 300 },
      },
    ],
    schemaVersion: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}
