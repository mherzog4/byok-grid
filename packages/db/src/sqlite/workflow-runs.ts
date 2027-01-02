import {
  MAXIMUM_WORKFLOW_ROW_BATCH_SIZE,
  workflowRowReferenceSchema,
  type CompiledWorkflowPlan,
  type CompiledWorkflowStep,
  type WorkflowNodeKind,
  type WorkflowRowReference,
} from '@byok-table/domain';
import {
  canWorkflowStepTransition,
  type WorkflowStepEvent,
  type WorkflowStepState,
} from '@byok-table/domain/workflow-step-transition';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  lt,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import {
  type SqliteDatabase,
  type SqliteTransaction,
  withSqliteWriteTransaction,
} from './client';
import {
  workflowRuns,
  workflowStepRuns,
  workflowVersions,
  workflows,
  workspaceMembers,
  outboxEvents,
} from './schema';

export class SqliteWorkflowRunAccessError extends Error {}
export class SqliteWorkflowRunConflictError extends Error {}
export class SqliteWorkflowStepClaimLostError extends Error {}
export class SqliteWorkflowRunValidationError extends Error {}

export interface SqliteClaimedWorkflowStep {
  attempt: number;
  kind: WorkflowNodeKind;
  runId: string;
  stepId: string;
  workspaceId: string;
}

export interface SqliteClaimedWorkflowStepExecution {
  inbound: Array<{
    output: unknown;
    sourceHandle: string;
    sourceStepId: string;
    targetHandle: string;
  }>;
  runInput: Readonly<Record<string, unknown>>;
  requestedByUserId: string;
  step: CompiledWorkflowStep;
}

export interface SqliteWorkflowRunSummary {
  createdAt: Date;
  errorCode: string | null;
  errorMessage: string | null;
  finishedAt: Date | null;
  graphDigest: string;
  id: string;
  startedAt: Date | null;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  workflowId: string;
  workflowVersion: number;
  workspaceId: string;
}

export interface SqliteWorkflowGridContext {
  searchQuery: string | null;
  tableId: string;
  triggerNodeId: string;
  viewId: string | null;
}

export interface SqliteWorkflowStepOutputSummary {
  gridContext: SqliteWorkflowGridContext | null;
  handle: string;
  rowCount: number;
  sampleRows: WorkflowRowReference[];
  truncated: boolean;
}

export interface SqliteWorkflowRunDetails extends SqliteWorkflowRunSummary {
  steps: Array<{
    attempt: number;
    destinationRowCount: number | null;
    errorCode: string | null;
    errorMessage: string | null;
    finishedAt: Date | null;
    kind: WorkflowNodeKind;
    outputSummary: SqliteWorkflowStepOutputSummary[];
    startedAt: Date | null;
    status:
      | 'blocked'
      | 'ready'
      | 'running'
      | 'succeeded'
      | 'failed'
      | 'skipped'
      | 'cancelled';
    stepId: string;
  }>;
}

export interface SqliteWorkflowRunPage {
  nextCursor: string | null;
  runs: SqliteWorkflowRunDetails[];
}

interface WorkflowRunScope {
  userId: string;
  workspaceId: string;
}

interface WorkflowRunHistoryCursor {
  createdAt: Date;
  id: string;
  workflowId: string;
  workspaceId: string;
}

export async function createSqliteWorkflowRun(
  db: SqliteDatabase,
  input: WorkflowRunScope & {
    runInput?: Readonly<Record<string, unknown>>;
    workflowId: string;
  }
): Promise<SqliteWorkflowRunSummary> {
  const runInput = parseRunInput(input.runInput ?? {});
  return withSqliteWriteTransaction(db, async (tx) => {
    const [published] = await tx
      .select({
        compiledPlan: workflowVersions.compiledPlan,
        graphDigest: workflowVersions.graphDigest,
        version: workflowVersions.version,
        workflow: workflows,
      })
      .from(workflows)
      .innerJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, workflows.workspaceId),
          eq(workspaceMembers.userId, input.userId)
        )
      )
      .innerJoin(
        workflowVersions,
        and(
          eq(workflowVersions.workflowId, workflows.id),
          eq(workflowVersions.version, workflows.publishedVersion),
          eq(workflowVersions.workspaceId, workflows.workspaceId)
        )
      )
      .where(
        and(
          eq(workflows.id, input.workflowId),
          eq(workflows.workspaceId, input.workspaceId),
          eq(workflows.state, 'active')
        )
      )
      .limit(1);
    if (!published) {
      throw new SqliteWorkflowRunAccessError(
        'The active workflow is not accessible.'
      );
    }
    if (!published.compiledPlan) {
      throw new SqliteWorkflowRunConflictError(
        'The published workflow predates executable plans and must be republished.'
      );
    }

    const [created] = await tx
      .insert(workflowRuns)
      .values({
        graphDigest: published.graphDigest,
        input: runInput,
        requestedByUserId: input.userId,
        workflowId: published.workflow.id,
        workflowVersion: published.version,
        workspaceId: input.workspaceId,
      })
      .returning();
    if (!created) throw new Error('The workflow run could not be created.');

    const entries = new Set(published.compiledPlan.entryStepIds);
    await tx.insert(workflowStepRuns).values(
      published.compiledPlan.steps.map((step) => ({
        runId: created.id,
        status: entries.has(step.stepId)
          ? ('ready' as const)
          : ('blocked' as const),
        stepId: step.stepId,
        stepKind: step.kind,
        workspaceId: input.workspaceId,
      }))
    );
    await tx.insert(outboxEvents).values({
      aggregateId: created.id,
      aggregateType: 'workflow_run',
      eventType: 'workflow.run_requested',
      payload: { runId: created.id, workspaceId: input.workspaceId },
      workspaceId: input.workspaceId,
    });
    return mapRun(created);
  });
}

export async function listSqliteWorkflowRuns(
  db: SqliteDatabase,
  input: WorkflowRunScope & {
    cursor?: string | null;
    limit?: number;
    workflowId: string;
  }
): Promise<SqliteWorkflowRunPage> {
  const [accessible] = await db
    .select({ id: workflows.id })
    .from(workflows)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workflows.workspaceId),
        eq(workspaceMembers.userId, input.userId)
      )
    )
    .where(
      and(
        eq(workflows.id, input.workflowId),
        eq(workflows.workspaceId, input.workspaceId)
      )
    )
    .limit(1);
  if (!accessible) {
    throw new SqliteWorkflowRunAccessError(
      'The workflow run history is not accessible.'
    );
  }
  const limit = Math.max(1, Math.min(Math.trunc(input.limit ?? 20), 100));
  const cursor = input.cursor
    ? decodeWorkflowRunHistoryCursor(input.cursor, input)
    : null;
  const candidates = await db
    .select({
      createdAt: workflowRuns.createdAt,
      errorCode: workflowRuns.errorCode,
      errorMessage: workflowRuns.errorMessage,
      finishedAt: workflowRuns.finishedAt,
      graphDigest: workflowRuns.graphDigest,
      id: workflowRuns.id,
      plan: workflowVersions.compiledPlan,
      startedAt: workflowRuns.startedAt,
      status: workflowRuns.status,
      workflowId: workflowRuns.workflowId,
      workflowVersion: workflowRuns.workflowVersion,
      workspaceId: workflowRuns.workspaceId,
    })
    .from(workflowRuns)
    .innerJoin(
      workflowVersions,
      and(
        eq(workflowVersions.workflowId, workflowRuns.workflowId),
        eq(workflowVersions.version, workflowRuns.workflowVersion),
        eq(workflowVersions.workspaceId, workflowRuns.workspaceId)
      )
    )
    .where(
      and(
        eq(workflowRuns.workflowId, input.workflowId),
        eq(workflowRuns.workspaceId, input.workspaceId),
        cursor
          ? or(
              lt(workflowRuns.createdAt, cursor.createdAt),
              and(
                eq(workflowRuns.createdAt, cursor.createdAt),
                lt(workflowRuns.id, cursor.id)
              )
            )
          : undefined
      )
    )
    .orderBy(desc(workflowRuns.createdAt), desc(workflowRuns.id))
    .limit(limit + 1);
  const hasMore = candidates.length > limit;
  const page = candidates.slice(0, limit);
  if (page.length === 0) return { nextCursor: null, runs: [] };

  const runIds = page.map((run) => run.id);
  const steps = await db
    .select({
      attempt: workflowStepRuns.attempt,
      deliveredRows: jsonNumber('$.deliveredRows'),
      errorCode: workflowStepRuns.errorCode,
      errorMessage: workflowStepRuns.errorMessage,
      finishedAt: workflowStepRuns.finishedAt,
      kind: workflowStepRuns.stepKind,
      matchedCount: jsonArrayLength('$.matched.rows'),
      matchedSample0: jsonValue('$.matched.rows[0]'),
      matchedSample1: jsonValue('$.matched.rows[1]'),
      matchedSample2: jsonValue('$.matched.rows[2]'),
      matchedSample3: jsonValue('$.matched.rows[3]'),
      matchedSample4: jsonValue('$.matched.rows[4]'),
      rejectedCount: jsonArrayLength('$.rejected.rows'),
      rejectedSample0: jsonValue('$.rejected.rows[0]'),
      rejectedSample1: jsonValue('$.rejected.rows[1]'),
      rejectedSample2: jsonValue('$.rejected.rows[2]'),
      rejectedSample3: jsonValue('$.rejected.rows[3]'),
      rejectedSample4: jsonValue('$.rejected.rows[4]'),
      rowsCount: jsonArrayLength('$.rows.rows'),
      rowsSample0: jsonValue('$.rows.rows[0]'),
      rowsSample1: jsonValue('$.rows.rows[1]'),
      rowsSample2: jsonValue('$.rows.rows[2]'),
      rowsSample3: jsonValue('$.rows.rows[3]'),
      rowsSample4: jsonValue('$.rows.rows[4]'),
      runId: workflowStepRuns.runId,
      startedAt: workflowStepRuns.startedAt,
      status: workflowStepRuns.status,
      stepId: workflowStepRuns.stepId,
      writtenRows: jsonNumber('$.writtenRows'),
    })
    .from(workflowStepRuns)
    .where(
      and(
        eq(workflowStepRuns.workspaceId, input.workspaceId),
        inArray(workflowStepRuns.runId, runIds)
      )
    )
    .orderBy(asc(workflowStepRuns.stepId));
  const contextsByRun = new Map(
    page.map((run) => [run.id, workflowStepGridContexts(run.plan)])
  );
  const stepsByRun = new Map<string, SqliteWorkflowRunDetails['steps']>();
  for (const step of steps) {
    stepsByRun.set(step.runId, [
      ...(stepsByRun.get(step.runId) ?? []),
      {
        attempt: step.attempt,
        destinationRowCount: projectedDestinationRowCount(step),
        errorCode: step.errorCode,
        errorMessage: step.errorMessage,
        finishedAt: step.finishedAt,
        kind: step.kind,
        outputSummary: projectedWorkflowStepOutput(
          step,
          contextsByRun.get(step.runId)?.get(step.stepId) ?? null
        ),
        startedAt: step.startedAt,
        status: step.status,
        stepId: step.stepId,
      },
    ]);
  }
  const runs = page.map(({ plan: _plan, ...run }) => ({
    ...run,
    steps: stepsByRun.get(run.id) ?? [],
  }));
  const last = runs.at(-1);
  return {
    nextCursor: hasMore && last ? encodeWorkflowRunHistoryCursor(last) : null,
    runs,
  };
}

export async function claimSqliteWorkflowSteps(
  db: SqliteDatabase,
  input: {
    claimId: string;
    leaseSeconds?: number;
    limit?: number;
    now?: Date;
    runId?: string;
    workspaceId?: string;
  }
): Promise<SqliteClaimedWorkflowStep[]> {
  assertClaimId(input.claimId);
  if (Boolean(input.runId) !== Boolean(input.workspaceId)) {
    throw new SqliteWorkflowRunValidationError(
      'A scoped workflow claim requires both run and workspace identifiers.'
    );
  }
  const now = input.now ?? new Date();
  const leaseSeconds = Math.max(
    30,
    Math.min(Math.trunc(input.leaseSeconds ?? 300), 3_600)
  );
  const staleBefore = new Date(now.getTime() - leaseSeconds * 1_000);
  const limit = Math.max(1, Math.min(Math.trunc(input.limit ?? 25), 250));

  return withSqliteWriteTransaction(db, async (tx) => {
    const eligible = workflowStepEligibility(tx, now, staleBefore, input);
    const candidates = await tx
      .select({
        runId: workflowStepRuns.runId,
        status: workflowStepRuns.status,
        stepId: workflowStepRuns.stepId,
      })
      .from(workflowStepRuns)
      .where(eligible)
      .orderBy(asc(workflowStepRuns.updatedAt), asc(workflowStepRuns.stepId))
      .limit(limit);
    if (candidates.length === 0) return [];
    for (const candidate of candidates) {
      assertWorkflowStepTransition(
        candidate.status,
        candidate.status === 'ready' ? 'CLAIM' : 'RECLAIM'
      );
    }

    const candidateScope = or(
      ...candidates.map((candidate) =>
        and(
          eq(workflowStepRuns.runId, candidate.runId),
          eq(workflowStepRuns.stepId, candidate.stepId)
        )
      )
    )!;
    const claimed = await tx
      .update(workflowStepRuns)
      .set({
        attempt: sql`${workflowStepRuns.attempt} + 1`,
        claimId: input.claimId,
        claimedAt: now,
        errorCode: null,
        errorMessage: null,
        nextAttemptAt: null,
        startedAt: sql`coalesce(${workflowStepRuns.startedAt}, ${now})`,
        status: 'running',
        updatedAt: now,
      })
      .where(and(candidateScope, eligible))
      .returning({
        attempt: workflowStepRuns.attempt,
        kind: workflowStepRuns.stepKind,
        runId: workflowStepRuns.runId,
        stepId: workflowStepRuns.stepId,
        workspaceId: workflowStepRuns.workspaceId,
      });
    if (claimed.length !== candidates.length) {
      throw new SqliteWorkflowRunConflictError(
        'The workflow step lease could not be acquired atomically.'
      );
    }
    const runIds = [...new Set(claimed.map((step) => step.runId))];
    await tx
      .update(workflowRuns)
      .set({
        startedAt: sql`coalesce(${workflowRuns.startedAt}, ${now})`,
        status: 'running',
        updatedAt: now,
      })
      .where(
        and(inArray(workflowRuns.id, runIds), eq(workflowRuns.status, 'queued'))
      );
    const order = new Map(
      candidates.map((candidate, index) => [
        `${candidate.runId}:${candidate.stepId}`,
        index,
      ])
    );
    return claimed.sort(
      (left, right) =>
        order.get(`${left.runId}:${left.stepId}`)! -
        order.get(`${right.runId}:${right.stepId}`)!
    );
  });
}

export async function getSqliteWorkflowRunClaimState(
  db: SqliteDatabase,
  input: {
    leaseSeconds?: number;
    now?: Date;
    runId: string;
    workspaceId: string;
  }
): Promise<{ status: 'drained' } | { nextClaimAt: Date; status: 'pending' }> {
  const now = input.now ?? new Date();
  const leaseSeconds = Math.max(
    30,
    Math.min(Math.trunc(input.leaseSeconds ?? 300), 3_600)
  );
  const [run] = await db
    .select({ status: workflowRuns.status })
    .from(workflowRuns)
    .where(
      and(
        eq(workflowRuns.id, input.runId),
        eq(workflowRuns.workspaceId, input.workspaceId)
      )
    )
    .limit(1);
  if (!run) {
    throw new SqliteWorkflowRunAccessError(
      'The workflow run is not accessible.'
    );
  }
  if (run.status !== 'queued' && run.status !== 'running') {
    return { status: 'drained' };
  }

  const steps = await db
    .select({
      claimedAt: workflowStepRuns.claimedAt,
      nextAttemptAt: workflowStepRuns.nextAttemptAt,
      status: workflowStepRuns.status,
    })
    .from(workflowStepRuns)
    .where(
      and(
        eq(workflowStepRuns.runId, input.runId),
        eq(workflowStepRuns.workspaceId, input.workspaceId),
        inArray(workflowStepRuns.status, ['ready', 'running'])
      )
    );
  const nextClaimAt = steps.reduce<Date | null>((earliest, step) => {
    const candidate =
      step.status === 'ready'
        ? (step.nextAttemptAt ?? now)
        : new Date(
            (step.claimedAt?.getTime() ?? now.getTime()) +
              leaseSeconds * 1_000 +
              1
          );
    return !earliest || candidate < earliest ? candidate : earliest;
  }, null);
  return {
    nextClaimAt: nextClaimAt ?? new Date(now.getTime() + 1_000),
    status: 'pending',
  };
}

export async function getClaimedSqliteWorkflowStepExecution(
  db: SqliteDatabase,
  input: {
    claimId: string;
    runId: string;
    stepId: string;
    workspaceId: string;
  }
): Promise<SqliteClaimedWorkflowStepExecution> {
  assertClaimId(input.claimId);
  const [execution] = await db
    .select({
      plan: workflowVersions.compiledPlan,
      requestedByUserId: workflowRuns.requestedByUserId,
      runInput: workflowRuns.input,
    })
    .from(workflowStepRuns)
    .innerJoin(
      workflowRuns,
      and(
        eq(workflowRuns.id, workflowStepRuns.runId),
        eq(workflowRuns.workspaceId, workflowStepRuns.workspaceId)
      )
    )
    .innerJoin(
      workflowVersions,
      and(
        eq(workflowVersions.workflowId, workflowRuns.workflowId),
        eq(workflowVersions.version, workflowRuns.workflowVersion),
        eq(workflowVersions.workspaceId, workflowRuns.workspaceId)
      )
    )
    .where(
      and(
        eq(workflowStepRuns.runId, input.runId),
        eq(workflowStepRuns.stepId, input.stepId),
        eq(workflowStepRuns.workspaceId, input.workspaceId),
        eq(workflowStepRuns.claimId, input.claimId),
        eq(workflowStepRuns.status, 'running'),
        eq(workflowRuns.status, 'running')
      )
    )
    .limit(1);
  if (!execution) {
    throw new SqliteWorkflowStepClaimLostError(
      'The claimed workflow step is not active.'
    );
  }
  if (!execution.plan) {
    throw new SqliteWorkflowRunConflictError(
      'The workflow run has no executable published plan.'
    );
  }
  if (!execution.requestedByUserId) {
    throw new SqliteWorkflowRunAccessError(
      'The workflow run no longer has an authorized requesting user.'
    );
  }
  const step = requirePlanStep(execution.plan, input.stepId);
  if (step.inboundRoutes.length === 0) {
    return {
      inbound: [],
      requestedByUserId: execution.requestedByUserId,
      runInput: execution.runInput,
      step,
    };
  }

  const predecessorIds = [
    ...new Set(step.inboundRoutes.map((route) => route.sourceStepId)),
  ];
  const predecessors = await db
    .select({
      output: workflowStepRuns.output,
      status: workflowStepRuns.status,
      stepId: workflowStepRuns.stepId,
    })
    .from(workflowStepRuns)
    .where(
      and(
        eq(workflowStepRuns.runId, input.runId),
        eq(workflowStepRuns.workspaceId, input.workspaceId),
        inArray(workflowStepRuns.stepId, predecessorIds)
      )
    );
  const outputs = new Map(
    predecessors
      .filter((predecessor) => predecessor.status === 'succeeded')
      .map((predecessor) => [predecessor.stepId, predecessor.output])
  );
  const inbound = step.inboundRoutes.flatMap((route) =>
    outputs.has(route.sourceStepId)
      ? [
          {
            output: outputs.get(route.sourceStepId),
            sourceHandle: route.sourceHandle,
            sourceStepId: route.sourceStepId,
            targetHandle: route.targetHandle,
          },
        ]
      : []
  );
  if (inbound.length === 0) {
    throw new SqliteWorkflowRunConflictError(
      'The workflow step has no completed active predecessor.'
    );
  }
  return {
    inbound,
    requestedByUserId: execution.requestedByUserId,
    runInput: execution.runInput,
    step,
  };
}

export async function completeSqliteWorkflowStep(
  db: SqliteDatabase,
  input: {
    activeOutputHandles: readonly string[];
    claimId: string;
    output?: unknown;
    runId: string;
    stepId: string;
    workspaceId: string;
    now?: Date;
  }
): Promise<'running' | 'succeeded'> {
  assertClaimId(input.claimId);
  const output =
    input.output === undefined ? null : parseJsonValue(input.output, 1_048_576);
  const now = input.now ?? new Date();
  return withSqliteWriteTransaction(db, async (tx) => {
    const execution = await loadRunExecution(tx, input);
    const step = requirePlanStep(execution.plan, input.stepId);
    const allowedHandles = new Set(
      step.outboundRoutes.map((route) => route.sourceHandle)
    );
    const activeHandles = new Set(input.activeOutputHandles);
    if (
      activeHandles.size !== input.activeOutputHandles.length ||
      [...activeHandles].some((handle) => !allowedHandles.has(handle))
    ) {
      throw new SqliteWorkflowRunValidationError(
        'The workflow step selected an invalid output route.'
      );
    }

    const activeTargets = new Set(
      step.outboundRoutes
        .filter((route) => activeHandles.has(route.sourceHandle))
        .map((route) => route.targetStepId)
    );
    const inactiveTargets = step.outboundRoutes
      .filter((route) => !activeHandles.has(route.sourceHandle))
      .map((route) => route.targetStepId);
    const skipped = collectSkippedDescendants(
      execution.plan,
      inactiveTargets,
      activeTargets
    );
    const proposedTransitions = new Map<string, WorkflowStepEvent>([
      [input.stepId, 'COMPLETE'],
      ...[...activeTargets].map((stepId) => [stepId, 'ACTIVATE'] as const),
      ...[...skipped].map((stepId) => [stepId, 'SKIP'] as const),
    ]);
    const transitionSteps = await tx
      .select({
        status: workflowStepRuns.status,
        stepId: workflowStepRuns.stepId,
      })
      .from(workflowStepRuns)
      .where(
        and(
          eq(workflowStepRuns.runId, input.runId),
          eq(workflowStepRuns.workspaceId, input.workspaceId),
          inArray(workflowStepRuns.stepId, [...proposedTransitions.keys()])
        )
      );
    if (transitionSteps.length !== proposedTransitions.size) {
      throw new SqliteWorkflowRunConflictError(
        'A workflow step no longer exists.'
      );
    }
    for (const transitionStep of transitionSteps) {
      const event = proposedTransitions.get(transitionStep.stepId);
      if (!event) {
        throw new Error(
          'A selected workflow step transition was not proposed.'
        );
      }
      assertWorkflowStepTransition(transitionStep.status, event);
    }

    const [completed] = await tx
      .update(workflowStepRuns)
      .set({
        claimId: null,
        claimedAt: null,
        errorCode: null,
        errorMessage: null,
        finishedAt: now,
        nextAttemptAt: null,
        output,
        status: 'succeeded',
        updatedAt: now,
      })
      .where(
        and(
          eq(workflowStepRuns.runId, input.runId),
          eq(workflowStepRuns.stepId, input.stepId),
          eq(workflowStepRuns.workspaceId, input.workspaceId),
          eq(workflowStepRuns.claimId, input.claimId),
          eq(workflowStepRuns.status, 'running')
        )
      )
      .returning({ stepId: workflowStepRuns.stepId });
    if (!completed) {
      throw new SqliteWorkflowRunConflictError(
        'The workflow step lease expired before completion.'
      );
    }

    if (activeTargets.size > 0) {
      await tx
        .update(workflowStepRuns)
        .set({ status: 'ready', updatedAt: now })
        .where(
          and(
            eq(workflowStepRuns.runId, input.runId),
            eq(workflowStepRuns.workspaceId, input.workspaceId),
            eq(workflowStepRuns.status, 'blocked'),
            inArray(workflowStepRuns.stepId, [...activeTargets])
          )
        );
    }
    if (skipped.size > 0) {
      await tx
        .update(workflowStepRuns)
        .set({ finishedAt: now, status: 'skipped', updatedAt: now })
        .where(
          and(
            eq(workflowStepRuns.runId, input.runId),
            eq(workflowStepRuns.workspaceId, input.workspaceId),
            eq(workflowStepRuns.status, 'blocked'),
            inArray(workflowStepRuns.stepId, [...skipped])
          )
        );
    }

    const [remaining] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(workflowStepRuns)
      .where(
        and(
          eq(workflowStepRuns.runId, input.runId),
          inArray(workflowStepRuns.status, ['blocked', 'ready', 'running'])
        )
      );
    if (Number(remaining?.count ?? 0) > 0) return 'running';
    await tx
      .update(workflowRuns)
      .set({ finishedAt: now, status: 'succeeded', updatedAt: now })
      .where(
        and(
          eq(workflowRuns.id, input.runId),
          eq(workflowRuns.workspaceId, input.workspaceId),
          eq(workflowRuns.status, 'running')
        )
      );
    return 'succeeded';
  });
}

export async function retrySqliteWorkflowStep(
  db: SqliteDatabase,
  input: {
    claimId: string;
    errorCode: string;
    errorMessage: string;
    retryAt: Date;
    runId: string;
    stepId: string;
    workspaceId: string;
  }
): Promise<void> {
  assertClaimId(input.claimId);
  await withSqliteWriteTransaction(db, async (tx) => {
    const status = await loadWorkflowStepState(tx, input);
    assertWorkflowStepTransition(status, 'RETRY');
    const [retried] = await tx
      .update(workflowStepRuns)
      .set({
        claimId: null,
        claimedAt: null,
        errorCode: safeCode(input.errorCode),
        errorMessage: safeMessage(input.errorMessage),
        nextAttemptAt: input.retryAt,
        status: 'ready',
        updatedAt: new Date(),
      })
      .where(stepClaimScope(input))
      .returning({ stepId: workflowStepRuns.stepId });
    if (!retried) {
      throw new SqliteWorkflowRunConflictError(
        'The workflow step lease expired before retry scheduling.'
      );
    }
    await enqueueWorkflowRunWake(tx, {
      runId: input.runId,
      wakeAt: input.retryAt,
      workspaceId: input.workspaceId,
    });
  });
}

export async function scheduleSqliteWorkflowRunWake(
  db: SqliteDatabase,
  input: { runId: string; wakeAt: Date; workspaceId: string }
): Promise<void> {
  await withSqliteWriteTransaction(db, (tx) =>
    enqueueWorkflowRunWake(tx, input)
  );
}

export async function failSqliteWorkflowStep(
  db: SqliteDatabase,
  input: {
    claimId: string;
    errorCode: string;
    errorMessage: string;
    runId: string;
    stepId: string;
    workspaceId: string;
    now?: Date;
  }
): Promise<void> {
  assertClaimId(input.claimId);
  const now = input.now ?? new Date();
  const errorCode = safeCode(input.errorCode);
  const errorMessage = safeMessage(input.errorMessage);
  await withSqliteWriteTransaction(db, async (tx) => {
    const unfinished = await tx
      .select({
        status: workflowStepRuns.status,
        stepId: workflowStepRuns.stepId,
      })
      .from(workflowStepRuns)
      .where(
        and(
          eq(workflowStepRuns.runId, input.runId),
          eq(workflowStepRuns.workspaceId, input.workspaceId),
          inArray(workflowStepRuns.status, ['blocked', 'ready', 'running'])
        )
      );
    const current = unfinished.find((step) => step.stepId === input.stepId);
    if (!current) {
      const status = await loadWorkflowStepState(tx, input);
      assertWorkflowStepTransition(status, 'FAIL');
      throw new SqliteWorkflowRunConflictError(
        'The workflow step is not available for failure recording.'
      );
    }
    assertWorkflowStepTransition(current.status, 'FAIL');
    for (const sibling of unfinished) {
      if (sibling.stepId !== input.stepId) {
        assertWorkflowStepTransition(sibling.status, 'CANCEL');
      }
    }

    const [failed] = await tx
      .update(workflowStepRuns)
      .set({
        claimId: null,
        claimedAt: null,
        errorCode,
        errorMessage,
        finishedAt: now,
        status: 'failed',
        updatedAt: now,
      })
      .where(stepClaimScope(input))
      .returning({ stepId: workflowStepRuns.stepId });
    if (!failed) {
      throw new SqliteWorkflowRunConflictError(
        'The workflow step lease expired before failure recording.'
      );
    }
    await tx
      .update(workflowStepRuns)
      .set({
        claimId: null,
        claimedAt: null,
        finishedAt: now,
        status: 'cancelled',
        updatedAt: now,
      })
      .where(
        and(
          eq(workflowStepRuns.runId, input.runId),
          eq(workflowStepRuns.workspaceId, input.workspaceId),
          inArray(workflowStepRuns.status, ['blocked', 'ready', 'running'])
        )
      );
    await tx
      .update(workflowRuns)
      .set({
        errorCode,
        errorMessage,
        finishedAt: now,
        status: 'failed',
        updatedAt: now,
      })
      .where(
        and(
          eq(workflowRuns.id, input.runId),
          eq(workflowRuns.workspaceId, input.workspaceId),
          inArray(workflowRuns.status, ['queued', 'running'])
        )
      );
  });
}

async function enqueueWorkflowRunWake(
  db: SqliteTransaction,
  input: { runId: string; wakeAt: Date; workspaceId: string }
): Promise<void> {
  const [active] = await db
    .select({ id: workflowRuns.id })
    .from(workflowRuns)
    .where(
      and(
        eq(workflowRuns.id, input.runId),
        eq(workflowRuns.workspaceId, input.workspaceId),
        inArray(workflowRuns.status, ['queued', 'running'])
      )
    )
    .limit(1);
  if (!active) return;

  const [scheduled] = await db
    .select({ id: outboxEvents.id })
    .from(outboxEvents)
    .where(
      and(
        eq(outboxEvents.aggregateId, input.runId),
        eq(outboxEvents.workspaceId, input.workspaceId),
        eq(outboxEvents.eventType, 'workflow.run_requested'),
        isNull(outboxEvents.publishedAt),
        isNull(outboxEvents.dispatchClaimId),
        or(
          isNull(outboxEvents.dispatchNextAttemptAt),
          lte(outboxEvents.dispatchNextAttemptAt, input.wakeAt)
        )
      )
    )
    .limit(1);
  if (scheduled) return;

  await db.insert(outboxEvents).values({
    aggregateId: input.runId,
    aggregateType: 'workflow_run',
    dispatchNextAttemptAt: input.wakeAt,
    eventType: 'workflow.run_requested',
    payload: { runId: input.runId, workspaceId: input.workspaceId },
    workspaceId: input.workspaceId,
  });
}

function workflowStepEligibility(
  db: Pick<SqliteDatabase, 'select'>,
  now: Date,
  staleBefore: Date,
  scope: { runId?: string; workspaceId?: string }
) {
  return and(
    scope.runId ? eq(workflowStepRuns.runId, scope.runId) : undefined,
    scope.workspaceId
      ? eq(workflowStepRuns.workspaceId, scope.workspaceId)
      : undefined,
    or(
      and(
        eq(workflowStepRuns.status, 'ready'),
        or(
          isNull(workflowStepRuns.nextAttemptAt),
          lte(workflowStepRuns.nextAttemptAt, now)
        )
      ),
      and(
        eq(workflowStepRuns.status, 'running'),
        lt(workflowStepRuns.claimedAt, staleBefore)
      )
    ),
    exists(
      db
        .select({ value: sql`1` })
        .from(workflowRuns)
        .where(
          and(
            eq(workflowRuns.id, workflowStepRuns.runId),
            inArray(workflowRuns.status, ['queued', 'running'])
          )
        )
    )
  )!;
}

async function loadRunExecution(
  db: Pick<SqliteDatabase, 'select'>,
  scope: { runId: string; workspaceId: string }
): Promise<{ plan: CompiledWorkflowPlan }> {
  const [execution] = await db
    .select({ plan: workflowVersions.compiledPlan })
    .from(workflowRuns)
    .innerJoin(
      workflowVersions,
      and(
        eq(workflowVersions.workflowId, workflowRuns.workflowId),
        eq(workflowVersions.version, workflowRuns.workflowVersion),
        eq(workflowVersions.workspaceId, workflowRuns.workspaceId)
      )
    )
    .where(
      and(
        eq(workflowRuns.id, scope.runId),
        eq(workflowRuns.workspaceId, scope.workspaceId),
        eq(workflowRuns.status, 'running')
      )
    )
    .limit(1);
  if (!execution?.plan) {
    throw new SqliteWorkflowRunAccessError('The workflow run is not active.');
  }
  return { plan: execution.plan };
}

function requirePlanStep(
  plan: CompiledWorkflowPlan,
  stepId: string
): CompiledWorkflowStep {
  const step = plan.steps.find((candidate) => candidate.stepId === stepId);
  if (!step) {
    throw new SqliteWorkflowRunValidationError(
      'The workflow step is not part of the published plan.'
    );
  }
  return step;
}

function collectSkippedDescendants(
  plan: CompiledWorkflowPlan,
  initialStepIds: readonly string[],
  protectedStepIds: ReadonlySet<string>
): Set<string> {
  const skipped = new Set<string>();
  const pending = [...initialStepIds];
  while (pending.length > 0) {
    const stepId = pending.shift()!;
    if (skipped.has(stepId) || protectedStepIds.has(stepId)) continue;
    skipped.add(stepId);
    const step = requirePlanStep(plan, stepId);
    pending.push(...step.outboundRoutes.map((route) => route.targetStepId));
  }
  return skipped;
}

async function loadWorkflowStepState(
  db: Pick<SqliteDatabase, 'select'>,
  input: { runId: string; stepId: string; workspaceId: string }
): Promise<WorkflowStepState> {
  const [step] = await db
    .select({ status: workflowStepRuns.status })
    .from(workflowStepRuns)
    .where(
      and(
        eq(workflowStepRuns.runId, input.runId),
        eq(workflowStepRuns.stepId, input.stepId),
        eq(workflowStepRuns.workspaceId, input.workspaceId)
      )
    )
    .limit(1);
  if (!step) {
    throw new SqliteWorkflowRunConflictError(
      'The workflow step no longer exists.'
    );
  }
  return step.status;
}

function assertWorkflowStepTransition(
  state: WorkflowStepState,
  event: WorkflowStepEvent
): void {
  if (!canWorkflowStepTransition(state, event)) {
    throw new SqliteWorkflowRunConflictError(
      `Workflow step transition ${state} + ${event} is not allowed.`
    );
  }
}

function stepClaimScope(input: {
  claimId: string;
  runId: string;
  stepId: string;
  workspaceId: string;
}) {
  return and(
    eq(workflowStepRuns.runId, input.runId),
    eq(workflowStepRuns.stepId, input.stepId),
    eq(workflowStepRuns.workspaceId, input.workspaceId),
    eq(workflowStepRuns.claimId, input.claimId),
    eq(workflowStepRuns.status, 'running')
  );
}

function assertClaimId(claimId: string): void {
  if (!claimId || claimId.length > 200 || /\p{Cc}/u.test(claimId)) {
    throw new SqliteWorkflowRunValidationError(
      'The workflow step claim identifier is invalid.'
    );
  }
}

function jsonArrayLength(path: string) {
  return sql<
    number | null
  >`json_array_length(${workflowStepRuns.output}, ${path})`;
}

function jsonNumber(path: string) {
  return sql<number | null>`json_extract(${workflowStepRuns.output}, ${path})`;
}

function jsonValue(path: string) {
  return sql<unknown>`json_extract(${workflowStepRuns.output}, ${path})`;
}

function projectedWorkflowStepOutput(
  step: {
    kind: WorkflowNodeKind;
    matchedCount: number | null;
    matchedSample0: unknown;
    matchedSample1: unknown;
    matchedSample2: unknown;
    matchedSample3: unknown;
    matchedSample4: unknown;
    rejectedCount: number | null;
    rejectedSample0: unknown;
    rejectedSample1: unknown;
    rejectedSample2: unknown;
    rejectedSample3: unknown;
    rejectedSample4: unknown;
    rowsCount: number | null;
    rowsSample0: unknown;
    rowsSample1: unknown;
    rowsSample2: unknown;
    rowsSample3: unknown;
    rowsSample4: unknown;
  },
  gridContext: SqliteWorkflowGridContext | null
): SqliteWorkflowStepOutputSummary[] {
  if (step.kind === 'logic.filter') {
    return [
      projectedOutputSummary(
        'matched',
        step.matchedCount,
        [
          step.matchedSample0,
          step.matchedSample1,
          step.matchedSample2,
          step.matchedSample3,
          step.matchedSample4,
        ],
        gridContext
      ),
      projectedOutputSummary(
        'rejected',
        step.rejectedCount,
        [
          step.rejectedSample0,
          step.rejectedSample1,
          step.rejectedSample2,
          step.rejectedSample3,
          step.rejectedSample4,
        ],
        gridContext
      ),
    ].filter((summary) => summary !== null);
  }
  if (
    step.kind !== 'trigger.table_rows' &&
    step.kind !== 'action.enrich_column'
  ) {
    return [];
  }
  const summary = projectedOutputSummary(
    'rows',
    step.rowsCount,
    [
      step.rowsSample0,
      step.rowsSample1,
      step.rowsSample2,
      step.rowsSample3,
      step.rowsSample4,
    ],
    gridContext
  );
  return summary ? [summary] : [];
}

function projectedOutputSummary(
  handle: string,
  count: number | null,
  samples: readonly unknown[],
  gridContext: SqliteWorkflowGridContext | null
): SqliteWorkflowStepOutputSummary | null {
  const rowCount = boundedWorkflowRowCount(count);
  if (rowCount === null) return null;
  return {
    gridContext,
    handle,
    rowCount,
    sampleRows: samples.flatMap((sample) => {
      const value = parseProjectedWorkflowRow(sample);
      return value ? [value] : [];
    }),
    truncated: rowCount > 5,
  };
}

function projectedDestinationRowCount(step: {
  deliveredRows: number | null;
  kind: WorkflowNodeKind;
  writtenRows: number | null;
}): number | null {
  if (step.kind === 'destination.send_webhook') {
    return boundedWorkflowRowCount(step.deliveredRows);
  }
  if (step.kind === 'destination.write_table') {
    return boundedWorkflowRowCount(step.writtenRows);
  }
  return null;
}

function boundedWorkflowRowCount(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAXIMUM_WORKFLOW_ROW_BATCH_SIZE
    ? value
    : null;
}

function parseProjectedWorkflowRow(
  value: unknown
): WorkflowRowReference | null {
  if (typeof value === 'string') {
    if (value.length > 1_024) return null;
    try {
      return (
        workflowRowReferenceSchema.safeParse(JSON.parse(value)).data ?? null
      );
    } catch {
      return null;
    }
  }
  return workflowRowReferenceSchema.safeParse(value).data ?? null;
}

function workflowStepGridContexts(
  plan: CompiledWorkflowPlan | null
): ReadonlyMap<string, SqliteWorkflowGridContext> {
  const contexts = new Map<string, SqliteWorkflowGridContext>();
  if (!plan) return contexts;
  for (const step of plan.steps) {
    if (
      step.kind === 'trigger.table_rows' &&
      'tableId' in step.configuration &&
      'searchQuery' in step.configuration &&
      'viewId' in step.configuration
    ) {
      contexts.set(step.stepId, {
        searchQuery: step.configuration.searchQuery,
        tableId: step.configuration.tableId,
        triggerNodeId: step.stepId,
        viewId: step.configuration.viewId,
      });
      continue;
    }
    const sourceStepId = step.inboundRoutes[0]?.sourceStepId;
    const context = sourceStepId ? contexts.get(sourceStepId) : undefined;
    if (context) contexts.set(step.stepId, context);
  }
  return contexts;
}

function encodeWorkflowRunHistoryCursor(
  run: Pick<
    SqliteWorkflowRunSummary,
    'createdAt' | 'id' | 'workflowId' | 'workspaceId'
  >
): string {
  return Buffer.from(
    JSON.stringify({
      createdAt: run.createdAt.toISOString(),
      id: run.id,
      workflowId: run.workflowId,
      workspaceId: run.workspaceId,
    })
  ).toString('base64url');
}

function decodeWorkflowRunHistoryCursor(
  cursor: string,
  scope: Pick<WorkflowRunHistoryCursor, 'workflowId' | 'workspaceId'>
): WorkflowRunHistoryCursor {
  if (cursor.length > 512) {
    throw new SqliteWorkflowRunValidationError(
      'The workflow run history cursor is invalid.'
    );
  }
  try {
    const value = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8')
    ) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Invalid cursor.');
    }
    const candidate = value as Record<string, unknown>;
    if (
      typeof candidate.createdAt !== 'string' ||
      typeof candidate.id !== 'string' ||
      typeof candidate.workflowId !== 'string' ||
      typeof candidate.workspaceId !== 'string' ||
      candidate.id.length > 128 ||
      candidate.workflowId !== scope.workflowId ||
      candidate.workspaceId !== scope.workspaceId
    ) {
      throw new Error('Invalid cursor shape.');
    }
    const createdAt = new Date(candidate.createdAt);
    if (
      Number.isNaN(createdAt.getTime()) ||
      createdAt.toISOString() !== candidate.createdAt
    ) {
      throw new Error('Invalid cursor timestamp.');
    }
    return {
      createdAt,
      id: candidate.id,
      workflowId: candidate.workflowId,
      workspaceId: candidate.workspaceId,
    };
  } catch (cause) {
    throw new SqliteWorkflowRunValidationError(
      'The workflow run history cursor is invalid.',
      { cause }
    );
  }
}

function parseJsonValue<T>(value: T, maximumBytes: number): T {
  let json: string;
  try {
    json = JSON.stringify(value);
  } catch {
    throw new SqliteWorkflowRunValidationError(
      'Workflow run data must be valid JSON.'
    );
  }
  if (json === undefined || Buffer.byteLength(json, 'utf8') > maximumBytes) {
    throw new SqliteWorkflowRunValidationError(
      'Workflow run data exceeds the storage limit.'
    );
  }
  return JSON.parse(json) as T;
}

function parseRunInput(
  value: Readonly<Record<string, unknown>>
): Readonly<Record<string, unknown>> {
  if (value === null || Array.isArray(value) || typeof value !== 'object') {
    throw new SqliteWorkflowRunValidationError(
      'Workflow run input must be a JSON object.'
    );
  }
  return parseJsonValue(value, 64 * 1_024);
}

function safeCode(value: string): string {
  const code = value.trim().slice(0, 120);
  if (!code || !/^[A-Za-z0-9_.-]+$/.test(code)) {
    throw new SqliteWorkflowRunValidationError(
      'The workflow error code is invalid.'
    );
  }
  return code;
}

function safeMessage(value: string): string {
  const message = value
    .replace(/[\r\n\t]/g, ' ')
    .trim()
    .slice(0, 500);
  if (!message) {
    throw new SqliteWorkflowRunValidationError(
      'The workflow error message is invalid.'
    );
  }
  return message;
}

function mapRun(
  run: typeof workflowRuns.$inferSelect
): SqliteWorkflowRunSummary {
  return {
    createdAt: run.createdAt,
    errorCode: run.errorCode,
    errorMessage: run.errorMessage,
    finishedAt: run.finishedAt,
    graphDigest: run.graphDigest,
    id: run.id,
    startedAt: run.startedAt,
    status: run.status,
    workflowId: run.workflowId,
    workflowVersion: run.workflowVersion,
    workspaceId: run.workspaceId,
  };
}
