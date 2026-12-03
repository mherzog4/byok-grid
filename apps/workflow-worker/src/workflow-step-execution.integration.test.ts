import {
  claimSqliteWorkflowSteps,
  createSqliteWorkflow,
  createSqliteWorkflowRun,
  migrateSqliteDatabase,
  openSqliteDatabase,
  publishSqliteWorkflow,
  type SqliteClaimedWorkflowStep,
  type SqliteDatabaseHandle,
} from '@byok-grid/db';
import { workflowRuns, workflowStepRuns } from '@byok-grid/db/sqlite/schema';
import { NonRetryableError } from '@hatchet-dev/typescript-sdk/v1';
import { eq } from 'drizzle-orm';
import { Effect, Layer } from 'effect';
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  makeWorkflowStepStore,
  makeWorkflowStepStoreLayer,
  runClaimedWorkflowStep,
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
    const workflow = await createSqliteWorkflow(handle.db, {
      graph: branchingGraph(),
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

  it('durably schedules a retry that is immediately eligible', async () => {
    const { claim, claimId, runId } = await createClaimedRun();

    await expect(
      run(
        claim,
        claimId,
        failingExecutor(
          new WorkflowStepRetryableError({
            cause: new Error('provider timeout'),
            code: 'workflow_step_execution_failed',
            message: 'The workflow step execution failed.',
          })
        )
      )
    ).resolves.toBe('retry');

    const step = await readStep(runId, triggerId);
    expect(step).toMatchObject({
      claimId: null,
      claimedAt: null,
      errorCode: 'workflow_step_execution_failed',
      errorMessage: 'The workflow step execution failed.',
      status: 'ready',
    });
    expect(step?.nextAttemptAt?.getTime()).toBeLessThanOrEqual(Date.now());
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

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const { claim, claimId } = await claimRun(run.id, `retry-${attempt}`);
      await expect(
        runStep(claim, claimId, failingExecutor(error))
      ).resolves.toBe('retry');
    }
    const { claim, claimId } = await claimRun(run.id, 'retry-3');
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

function branchingGraph() {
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
          tableId: '00000000-0000-4000-8000-000000000701',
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
