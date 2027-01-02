import {
  claimSqliteWorkflowSteps,
  completeSqliteWorkflowStep,
  createSqliteWorkflow,
  createSqliteWorkflowRun,
  createSqliteWorkspaceTable,
  migrateSqliteDatabase,
  openSqliteDatabase,
  publishSqliteWorkflow,
  SqliteConnectorRevokedError,
  SqliteWebhookConflictError,
  type SqliteClaimedWorkflowStep,
  type SqliteDatabaseHandle,
} from '@byok-table/db';
import { ConnectorError } from '@byok-table/connectors';
import {
  outboxEvents,
  workflowRuns,
  workflowStepRuns,
} from '@byok-table/db/sqlite/schema';
import { NonRetryableError } from '@hatchet-dev/typescript-sdk/v1';
import { and, eq, isNull } from 'drizzle-orm';
import { Effect, Fiber, Layer } from 'effect';
import { TestClock } from 'effect/testing';
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./database', () => ({ workflowDb: {} }));

import { executeWorkflowRunWithDatabase } from './execute-workflow-run';
import {
  makeWorkflowStepExecutorLayer,
  makeWorkflowStepStore,
  makeWorkflowStepStoreLayer,
  runClaimedWorkflowStep,
  runWorkflowStepStoreOperation,
  WorkflowStepExecutor,
  WorkflowStepPersistenceError,
  WorkflowStepRetryableError,
  WorkflowStepStore,
  WorkflowStepTerminalError,
  type WorkflowStepExecutorService,
} from './workflow-step-execution';

const userId = '00000000-0000-4000-8000-000000000501';
const workspaceId = '00000000-0000-4000-8000-000000000502';
const triggerId = '00000000-0000-4000-8000-000000000511';
const filterId = '00000000-0000-4000-8000-000000000512';
const matchedId = '00000000-0000-4000-8000-000000000513';
const rejectedId = '00000000-0000-4000-8000-000000000514';
const start = new Date('2030-01-01T12:00:00.000Z');
const maximumRetries = 2;

describe('Effect workflow step execution seam', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;
  let tableId: string;
  let workflowId: string;

  beforeEach(async () => {
    databasePath = join(
      tmpdir(),
      `byok-grid-effect-workflow-step-${randomUUID()}.sqlite`
    );
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    await migrateSqliteDatabase(handle.db);
    await handle.client.executeMultiple(`
      insert into users (id, email, name)
        values ('${userId}', 'effect-worker@example.test', 'Effect Worker');
      insert into workspaces (id, name, slug)
        values ('${workspaceId}', 'Effect Worker', 'effect-worker');
      insert into workspace_members (workspace_id, user_id, role)
        values ('${workspaceId}', '${userId}', 'owner');
    `);
    const table = await createSqliteWorkspaceTable(handle.db, {
      firstColumnName: 'Company',
      firstColumnValueType: 'text',
      name: 'Workflow input',
      userId,
      workspaceId,
    });
    tableId = table.id;
    await handle.client.executeMultiple(`
      insert into credentials (id, workspace_id, name, connector_id, encrypted_value)
        values ('00000000-0000-4000-8000-000000000701', '${workspaceId}', 'Signing', 'webhook', '{}');
      insert into webhook_destinations (id, workspace_id, table_id, created_by_user_id, name, endpoint_url, signing_credential_id) values
        ('00000000-0000-4000-8000-000000000702', '${workspaceId}', '${tableId}', '${userId}', 'Matched', 'https://example.test/matched', '00000000-0000-4000-8000-000000000701'),
        ('00000000-0000-4000-8000-000000000703', '${workspaceId}', '${tableId}', '${userId}', 'Rejected', 'https://example.test/rejected', '00000000-0000-4000-8000-000000000701');
    `);
    const workflow = await createSqliteWorkflow(handle.db, {
      graph: branchingGraph(tableId),
      name: 'Effect workflow',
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

  it('durably completes a successful claimed step', async () => {
    const { claim, claimId, runId } = await createClaimedRun();

    await expect(
      run(claim, claimId, succeedingExecutor({ selectedRows: 2 }))
    ).resolves.toBe('completed');

    const [step, filter, runRecord] = await Promise.all([
      readStep(runId, triggerId),
      readStep(runId, filterId),
      readRun(runId),
    ]);
    expect(step).toMatchObject({
      claimId: null,
      output: { selectedRows: 2 },
      status: 'succeeded',
    });
    expect(filter).toMatchObject({ status: 'ready' });
    expect(runRecord).toMatchObject({ status: 'running' });
  });

  it('executes a claimed step through the live executor layer', async () => {
    const { claim, claimId, runId } = await createClaimedRun();

    await expect(
      runClaimedWorkflowStep(
        { claim, claimId, maximumRetries },
        Layer.merge(
          makeWorkflowStepStoreLayer(handle.db),
          makeWorkflowStepExecutorLayer(handle.db)
        )
      )
    ).resolves.toBe('completed');

    expect(await readStep(runId, triggerId)).toMatchObject({
      status: 'succeeded',
    });
    expect(await readRun(runId)).toMatchObject({ status: 'succeeded' });
  });

  it('durably schedules a future retry with bounded backoff', async () => {
    const { claim, claimId, runId } = await createClaimedRun();
    const before = Date.now();

    await expect(
      runClaimedWorkflowStep(
        { claim, claimId, maximumRetries },
        Layer.merge(
          makeWorkflowStepStoreLayer(handle.db),
          makeWorkflowStepExecutorLayer(handle.db, async () => {
            throw new ConnectorError(
              'transient',
              'The provider timed out.',
              true
            );
          })
        )
      )
    ).resolves.toBe('retry');

    const step = await readStep(runId, triggerId);
    expect(step).toMatchObject({
      claimId: null,
      claimedAt: null,
      errorCode: 'workflow_step_transient',
      errorMessage: 'The provider timed out.',
      status: 'ready',
    });
    expect(step?.nextAttemptAt?.getTime()).toBeGreaterThanOrEqual(
      before + 1_000
    );
    expect(step?.nextAttemptAt?.getTime()).toBeLessThanOrEqual(
      Date.now() + 1_000
    );
    expect(await readRun(runId)).toMatchObject({ status: 'running' });
  });

  it('fails the run and cancels siblings after retry exhaustion', async () => {
    const run = await createSqliteWorkflowRun(handle.db, {
      userId,
      workflowId,
      workspaceId,
    });
    const error = new WorkflowStepRetryableError({
      cause: new Error('provider timeout'),
      code: 'workflow_step_execution_failed',
      message: 'The workflow step execution failed.',
    });

    let claimed = await claimRun(run.id, 'retry-1');
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      await expect(
        runStep(claimed.claim, claimed.claimId, failingExecutor(error))
      ).resolves.toBe('retry');
      const step = await readStep(run.id, triggerId);
      claimed = await claimRun(
        run.id,
        `retry-${attempt + 1}`,
        step!.nextAttemptAt!
      );
    }
    const { claim, claimId } = claimed;
    await expect(
      runStep(claim, claimId, failingExecutor(error))
    ).rejects.toBeInstanceOf(NonRetryableError);

    expect(await readStep(run.id, triggerId)).toMatchObject({
      errorCode: 'workflow_step_retries_exhausted',
      status: 'failed',
    });
    expect(await readRun(run.id)).toMatchObject({
      errorCode: 'workflow_step_retries_exhausted',
      status: 'failed',
    });
    const siblings = await handle.db
      .select()
      .from(workflowStepRuns)
      .where(eq(workflowStepRuns.runId, run.id));
    expect(
      siblings
        .filter((step) => step.stepId !== triggerId)
        .every((step) => step.status === 'cancelled')
    ).toBe(true);
  });

  it('fails terminally when completion output is invalid', async () => {
    const { claim, claimId, runId } = await createClaimedRun();

    await expect(
      run(claim, claimId, {
        execute: () =>
          Effect.succeed({
            activeOutputHandles: ['invalid'],
            output: { selectedRows: 1 },
          }),
      })
    ).rejects.toBeInstanceOf(NonRetryableError);

    expect(await readStep(runId, triggerId)).toMatchObject({
      errorCode: 'workflow_step_invalid',
      errorMessage: 'The workflow step output is invalid.',
      status: 'failed',
    });
  });

  it('preserves a NonRetryableError from a terminal child executor', async () => {
    const { claim, claimId, runId } = await createClaimedRun();
    const terminal = new NonRetryableError(
      'The child delivery exhausted retries.'
    );
    const layer = Layer.merge(
      makeWorkflowStepStoreLayer(handle.db),
      makeWorkflowStepExecutorLayer(handle.db, async () => {
        throw terminal;
      })
    );

    await expect(
      runClaimedWorkflowStep({ claim, claimId, maximumRetries }, layer)
    ).rejects.toBe(terminal);
    expect(await readStep(runId, triggerId)).toMatchObject({
      errorCode: 'workflow_step_non_retryable',
      errorMessage: 'The child delivery exhausted retries.',
      status: 'failed',
    });
  });

  it('durably records a terminal failure without retrying', async () => {
    const { claim, claimId, runId } = await createClaimedRun();

    await expect(
      run(
        claim,
        claimId,
        failingExecutor(
          new WorkflowStepTerminalError({
            cause: new Error('invalid configuration'),
            code: 'workflow_step_invalid',
            message: 'The workflow step configuration or data is invalid.',
          })
        )
      )
    ).rejects.toBeInstanceOf(NonRetryableError);

    expect(await readStep(runId, triggerId)).toMatchObject({
      errorCode: 'workflow_step_invalid',
      status: 'failed',
    });
    expect(await readRun(runId)).toMatchObject({
      errorCode: 'workflow_step_invalid',
      status: 'failed',
    });
  });

  it.each([
    {
      code: 'workflow_step_conflict',
      error: new SqliteWebhookConflictError('The destination is paused.'),
    },
    {
      code: 'workflow_step_policy',
      error: new SqliteConnectorRevokedError(
        'The connector is blocked by workspace policy.'
      ),
    },
  ])(
    'classifies terminal database and policy errors as $code',
    async ({ code, error }) => {
      const { claim, claimId, runId } = await createClaimedRun();
      const layer = Layer.merge(
        makeWorkflowStepStoreLayer(handle.db),
        makeWorkflowStepExecutorLayer(handle.db, async () => {
          throw error;
        })
      );

      await expect(
        runClaimedWorkflowStep({ claim, claimId, maximumRetries }, layer)
      ).rejects.toBeInstanceOf(NonRetryableError);
      expect(await readStep(runId, triggerId)).toMatchObject({
        errorCode: code,
        status: 'failed',
      });
    }
  );

  it('records an unexpected executor defect terminally without exposing or reclaiming it', async () => {
    const { claim, claimId, runId } = await createClaimedRun();
    const defect = new Error('unexpected executor defect with secret details');
    const execute = vi.fn(async () => {
      throw defect;
    });
    const layer = Layer.merge(
      makeWorkflowStepStoreLayer(handle.db),
      makeWorkflowStepExecutorLayer(handle.db, execute)
    );

    await expect(
      runClaimedWorkflowStep({ claim, claimId, maximumRetries }, layer)
    ).rejects.toMatchObject({
      cause: defect,
      message:
        'The workflow step failed because of an unexpected internal defect.',
    });
    expect(execute).toHaveBeenCalledOnce();
    expect(await readStep(runId, triggerId)).toMatchObject({
      claimId: null,
      errorCode: 'workflow_step_unexpected_defect',
      errorMessage:
        'The workflow step failed because of an unexpected internal defect.',
      status: 'failed',
    });
    expect(
      await claimSqliteWorkflowSteps(handle.db, {
        claimId: 'unexpected-defect-reclaimer',
        now: new Date(start.getTime() + 3_600_000),
        runId,
        workspaceId,
      })
    ).toEqual([]);
  });

  it('retries transient persistence failures with the Effect clock', async () => {
    const busy = Object.assign(new Error('database busy'), {
      code: 'SQLITE_BUSY',
    });
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(busy)
      .mockRejectedValueOnce(busy)
      .mockResolvedValue('stored');
    const program = Effect.gen(function* () {
      const fiber = yield* runWorkflowStepStoreOperation(
        operation,
        (cause) =>
          new WorkflowStepPersistenceError({
            cause,
            message: 'The workflow step load operation could not be persisted.',
            operation: 'load',
          })
      ).pipe(Effect.forkChild);
      yield* Effect.yieldNow;
      expect(operation).toHaveBeenCalledTimes(1);
      yield* TestClock.adjust('50 millis');
      expect(operation).toHaveBeenCalledTimes(2);
      yield* TestClock.adjust('100 millis');
      expect(yield* Fiber.join(fiber)).toBe('stored');
      expect(operation).toHaveBeenCalledTimes(3);
    });

    await Effect.runPromise(program.pipe(Effect.provide(TestClock.layer())));
  });

  it('does not retry an unexpected persistence defect', async () => {
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(new Error('unexpected persistence defect'));

    await expect(
      Effect.runPromise(
        runWorkflowStepStoreOperation(operation, () => undefined)
      )
    ).rejects.toThrow('unexpected persistence defect');
    expect(operation).toHaveBeenCalledOnce();
  });

  it('fails a genuine load-time predecessor conflict terminally', async () => {
    const runRecord = await createSqliteWorkflowRun(handle.db, {
      userId,
      workflowId,
      workspaceId,
    });
    const trigger = await claimRun(runRecord.id, 'trigger-worker');
    await completeSqliteWorkflowStep(handle.db, {
      activeOutputHandles: ['rows'],
      claimId: trigger.claimId,
      output: { rows: [] },
      runId: runRecord.id,
      stepId: triggerId,
      workspaceId,
    });
    const filter = await claimRun(runRecord.id, 'filter-worker');
    await handle.db
      .update(workflowStepRuns)
      .set({ status: 'failed' })
      .where(
        and(
          eq(workflowStepRuns.runId, runRecord.id),
          eq(workflowStepRuns.stepId, triggerId)
        )
      );

    await expect(
      runStep(
        filter.claim,
        filter.claimId,
        succeedingExecutor({ selectedRows: 1 })
      )
    ).rejects.toBeInstanceOf(NonRetryableError);
    expect(await readStep(runRecord.id, filterId)).toMatchObject({
      errorCode: 'workflow_step_conflict',
      errorMessage: 'The workflow step conflicts with current durable state.',
      status: 'failed',
    });
    expect(await readRun(runRecord.id)).toMatchObject({
      errorCode: 'workflow_step_conflict',
      status: 'failed',
    });
  });

  it('returns promptly and schedules a durable wake for a running lease', async () => {
    const runRecord = await createSqliteWorkflowRun(handle.db, {
      userId,
      workflowId,
      workspaceId,
    });
    await claimRun(runRecord.id, 'active-worker', start);
    await handle.db
      .update(outboxEvents)
      .set({ publishedAt: start })
      .where(eq(outboxEvents.aggregateId, runRecord.id));

    const result = await Promise.race([
      executeWorkflowRunWithDatabase(handle.db, {
        runId: runRecord.id,
        workspaceId,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error('executeWorkflowRun waited on the lease.')),
          250
        )
      ),
    ]);

    expect(result).toMatchObject({
      completedSteps: 0,
      nextClaimAt: new Date(start.getTime() + 300_001).toISOString(),
      status: 'pending',
    });
    const wakes = await handle.db
      .select()
      .from(outboxEvents)
      .where(isNull(outboxEvents.publishedAt));
    expect(wakes).toEqual([
      expect.objectContaining({
        dispatchNextAttemptAt: new Date(start.getTime() + 300_001),
        eventType: 'workflow.run_requested',
      }),
    ]);
  });

  it('treats a stale claim at load time as a fenced no-op', async () => {
    const runRecord = await createSqliteWorkflowRun(handle.db, {
      userId,
      workflowId,
      workspaceId,
    });
    const stale = await claimRun(runRecord.id, 'old-worker', start);
    const [replacement] = await claimSqliteWorkflowSteps(handle.db, {
      claimId: 'replacement-worker',
      leaseSeconds: 300,
      now: new Date(start.getTime() + 300_001),
      runId: runRecord.id,
      workspaceId,
    });
    const execute = vi.fn(() =>
      Effect.succeed({ activeOutputHandles: ['rows'], output: {} })
    );

    await expect(
      runStep(stale.claim, stale.claimId, { execute })
    ).resolves.toBe('stale');
    expect(execute).not.toHaveBeenCalled();
    expect(replacement).toMatchObject({ attempt: 2, stepId: triggerId });
    expect(await readStep(runRecord.id, triggerId)).toMatchObject({
      claimId: 'replacement-worker',
      status: 'running',
    });
  });

  it('treats stale completion as a fenced no-op', async () => {
    const runRecord = await createSqliteWorkflowRun(handle.db, {
      userId,
      workflowId,
      workspaceId,
    });
    const { claim, claimId } = await claimRun(
      runRecord.id,
      'old-worker',
      start
    );
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const executing = new Promise<void>((resolve) => {
      started = resolve;
    });
    const oldAttempt = runStep(claim, claimId, {
      execute: () =>
        Effect.promise(async () => {
          started();
          await gate;
          return { activeOutputHandles: ['rows'], output: { stale: true } };
        }),
    });
    await executing;

    const [replacement] = await claimSqliteWorkflowSteps(handle.db, {
      claimId: 'replacement-worker',
      leaseSeconds: 300,
      now: new Date(start.getTime() + 300_001),
      runId: runRecord.id,
      workspaceId,
    });
    expect(replacement).toMatchObject({ attempt: 2, stepId: triggerId });
    release();

    await expect(oldAttempt).resolves.toBe('stale');
    expect(await readStep(runRecord.id, triggerId)).toMatchObject({
      claimId: 'replacement-worker',
      status: 'running',
    });
    expect(await readRun(runRecord.id)).toMatchObject({ status: 'running' });
  });

  it('surfaces persistence failure as retryable without a false terminal result', async () => {
    const { claim, claimId, runId } = await createClaimedRun();
    const store = makeWorkflowStepStore(handle.db);
    let completionAttempts = 0;
    const layer = Layer.merge(
      Layer.succeed(WorkflowStepStore, {
        ...store,
        complete: () => {
          completionAttempts += 1;
          return Effect.fail(
            new WorkflowStepPersistenceError({
              cause: new Error('disk unavailable'),
              message:
                'The workflow step complete operation could not be persisted.',
              operation: 'complete',
            })
          );
        },
      }),
      Layer.succeed(
        WorkflowStepExecutor,
        succeedingExecutor({ selectedRows: 1 })
      )
    );

    await expect(
      runClaimedWorkflowStep({ claim, claimId, maximumRetries }, layer)
    ).rejects.not.toBeInstanceOf(NonRetryableError);
    expect(completionAttempts).toBe(1);
    expect(await readStep(runId, triggerId)).toMatchObject({
      claimId,
      status: 'running',
    });
    expect(await readRun(runId)).toMatchObject({ status: 'running' });
  });

  async function createClaimedRun() {
    const runRecord = await createSqliteWorkflowRun(handle.db, {
      userId,
      workflowId,
      workspaceId,
    });
    const claimed = await claimRun(runRecord.id, randomUUID());
    return { ...claimed, runId: runRecord.id };
  }

  async function claimRun(runId: string, claimId: string, now?: Date) {
    const [claim] = await claimSqliteWorkflowSteps(handle.db, {
      claimId,
      ...(now ? { now } : {}),
      runId,
      workspaceId,
    });
    if (!claim) throw new Error('Expected the workflow step to be claimed.');
    return { claim, claimId };
  }

  function run(
    claim: SqliteClaimedWorkflowStep,
    claimId: string,
    executor: WorkflowStepExecutorService
  ) {
    return runStep(claim, claimId, executor);
  }

  function runStep(
    claim: SqliteClaimedWorkflowStep,
    claimId: string,
    executor: WorkflowStepExecutorService
  ) {
    return runClaimedWorkflowStep(
      { claim, claimId, maximumRetries },
      Layer.merge(
        makeWorkflowStepStoreLayer(handle.db),
        Layer.succeed(WorkflowStepExecutor, executor)
      )
    );
  }

  function readStep(runId: string, stepId: string) {
    return handle.db
      .select()
      .from(workflowStepRuns)
      .where(eq(workflowStepRuns.runId, runId))
      .then((steps) => steps.find((step) => step.stepId === stepId));
  }

  function readRun(runId: string) {
    return handle.db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.id, runId))
      .then((runs) => runs[0]);
  }
});

function succeedingExecutor(
  output: Readonly<Record<string, unknown>>
): WorkflowStepExecutorService {
  return {
    execute: () => Effect.succeed({ activeOutputHandles: ['rows'], output }),
  };
}

function failingExecutor(
  error: WorkflowStepRetryableError | WorkflowStepTerminalError
): WorkflowStepExecutorService {
  return { execute: () => Effect.fail(error) };
}

function branchingGraph(tableId: string) {
  return {
    edges: [
      {
        id: '00000000-0000-4000-8000-000000000601',
        sourceHandle: 'rows',
        sourceNodeId: triggerId,
        targetHandle: 'rows',
        targetNodeId: filterId,
      },
      {
        id: '00000000-0000-4000-8000-000000000602',
        sourceHandle: 'matched',
        sourceNodeId: filterId,
        targetHandle: 'rows',
        targetNodeId: matchedId,
      },
      {
        id: '00000000-0000-4000-8000-000000000603',
        sourceHandle: 'rejected',
        sourceNodeId: filterId,
        targetHandle: 'rows',
        targetNodeId: rejectedId,
      },
    ],
    nodes: [
      {
        configuration: {
          searchQuery: null,
          tableId,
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
          destinationId: '00000000-0000-4000-8000-000000000702',
        },
        id: matchedId,
        kind: 'destination.send_webhook',
        name: 'Send matched',
        position: { x: 600, y: -150 },
      },
      {
        configuration: {
          destinationId: '00000000-0000-4000-8000-000000000703',
        },
        id: rejectedId,
        kind: 'destination.send_webhook',
        name: 'Send rejected',
        position: { x: 600, y: 150 },
      },
    ],
    schemaVersion: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}
