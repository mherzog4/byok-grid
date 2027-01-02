import { ConnectorError } from '@byok-table/connectors';
import {
  completeSqliteWorkflowStep,
  failSqliteWorkflowStep,
  getClaimedSqliteWorkflowStepExecution,
  retrySqliteWorkflowStep,
  SqliteConnectorRevokedError,
  SqliteEnrichmentAccessError,
  SqliteEnrichmentConflictError,
  SqliteEnrichmentValidationError,
  SqliteWebhookAccessError,
  SqliteWebhookConflictError,
  SqliteWebhookValidationError,
  SqliteWorkflowRunAccessError,
  SqliteWorkflowRunConflictError,
  SqliteWorkflowRunValidationError,
  SqliteWorkflowStepClaimLostError,
  type SqliteClaimedWorkflowStep,
  type SqliteClaimedWorkflowStepExecution,
  type SqliteDatabase,
} from '@byok-table/db';
import { NonRetryableError } from '@hatchet-dev/typescript-sdk/v1';
import { Clock, Context, Data, Effect, Layer, Schedule } from 'effect';
import { ZodError } from 'zod';
import {
  executeClaimedWorkflowStep,
  type WorkflowStepResult,
} from './execute-step';
import { RetryableWorkerTaskError } from './retryable-worker-task-error';

export class WorkflowStepRetryableError extends Data.TaggedError(
  'WorkflowStepRetryableError'
)<{
  readonly cause: unknown;
  readonly code: string;
  readonly message: string;
}> {}

export class WorkflowStepTerminalError extends Data.TaggedError(
  'WorkflowStepTerminalError'
)<{
  readonly cause: unknown;
  readonly code: string;
  readonly message: string;
}> {}

export class WorkflowStepClaimLostError extends Data.TaggedError(
  'WorkflowStepClaimLostError'
)<{
  readonly cause: unknown;
  readonly message: string;
  readonly operation: WorkflowStepStoreOperation;
}> {}

export class WorkflowStepPersistenceError extends Data.TaggedError(
  'WorkflowStepPersistenceError'
)<{
  readonly cause: unknown;
  readonly message: string;
  readonly operation: WorkflowStepStoreOperation;
}> {}

export type WorkflowStepExecutionError =
  | WorkflowStepRetryableError
  | WorkflowStepTerminalError
  | WorkflowStepClaimLostError
  | WorkflowStepPersistenceError;

type WorkflowStepStoreOperation = 'load' | 'complete' | 'retry' | 'fail';

type ClaimInput = {
  readonly claim: SqliteClaimedWorkflowStep;
  readonly claimId: string;
};

export interface WorkflowStepStoreService {
  readonly load: (
    input: ClaimInput
  ) => Effect.Effect<
    SqliteClaimedWorkflowStepExecution,
    | WorkflowStepTerminalError
    | WorkflowStepClaimLostError
    | WorkflowStepPersistenceError
  >;
  readonly complete: (
    input: ClaimInput & { readonly result: WorkflowStepResult }
  ) => Effect.Effect<
    void,
    | WorkflowStepTerminalError
    | WorkflowStepClaimLostError
    | WorkflowStepPersistenceError
  >;
  readonly retry: (
    input: ClaimInput & {
      readonly code: string;
      readonly message: string;
      readonly retryAt: Date;
    }
  ) => Effect.Effect<
    void,
    WorkflowStepClaimLostError | WorkflowStepPersistenceError
  >;
  readonly fail: (
    input: ClaimInput & { readonly code: string; readonly message: string }
  ) => Effect.Effect<
    void,
    WorkflowStepClaimLostError | WorkflowStepPersistenceError
  >;
}

export interface WorkflowStepExecutorService {
  readonly execute: (
    claim: SqliteClaimedWorkflowStep,
    execution: SqliteClaimedWorkflowStepExecution
  ) => Effect.Effect<
    WorkflowStepResult,
    WorkflowStepRetryableError | WorkflowStepTerminalError
  >;
}

export class WorkflowStepStore extends Context.Service<
  WorkflowStepStore,
  WorkflowStepStoreService
>()('byok-grid/WorkflowStepStore') {}

export class WorkflowStepExecutor extends Context.Service<
  WorkflowStepExecutor,
  WorkflowStepExecutorService
>()('byok-grid/WorkflowStepExecutor') {}

export function makeWorkflowStepStoreLayer(db: SqliteDatabase) {
  return Layer.succeed(WorkflowStepStore, makeWorkflowStepStore(db));
}

export function makeWorkflowStepExecutorLayer(
  db: SqliteDatabase,
  execute: typeof executeClaimedWorkflowStep = executeClaimedWorkflowStep
) {
  return Layer.succeed(WorkflowStepExecutor, {
    execute: (claim, execution) =>
      Effect.promise(() => execute(db, claim, execution)).pipe(
        Effect.catchDefect((cause) => {
          const error = classifyExecutionError(cause);
          return error ? Effect.fail(error) : Effect.die(cause);
        })
      ),
  });
}

export function makeWorkflowStepStore(
  db: SqliteDatabase
): WorkflowStepStoreService {
  return {
    load: ({ claim, claimId }) =>
      runWorkflowStepStoreOperation(
        () =>
          getClaimedSqliteWorkflowStepExecution(db, {
            claimId,
            runId: claim.runId,
            stepId: claim.stepId,
            workspaceId: claim.workspaceId,
          }),
        classifyLoadError
      ),
    complete: ({ claim, claimId, result }) =>
      runWorkflowStepStoreOperation(
        () =>
          completeSqliteWorkflowStep(db, {
            activeOutputHandles: result.activeOutputHandles,
            claimId,
            output: result.output,
            runId: claim.runId,
            stepId: claim.stepId,
            workspaceId: claim.workspaceId,
          }).then(() => undefined),
        classifyCompletionError
      ),
    retry: ({ claim, claimId, code, message, retryAt }) =>
      runWorkflowStepStoreOperation(
        () =>
          retrySqliteWorkflowStep(db, {
            claimId,
            errorCode: code,
            errorMessage: message,
            retryAt,
            runId: claim.runId,
            stepId: claim.stepId,
            workspaceId: claim.workspaceId,
          }),
        (cause) => classifySettlementError('retry', cause)
      ),
    fail: ({ claim, claimId, code, message }) =>
      runWorkflowStepStoreOperation(
        () =>
          failSqliteWorkflowStep(db, {
            claimId,
            errorCode: code,
            errorMessage: message,
            runId: claim.runId,
            stepId: claim.stepId,
            workspaceId: claim.workspaceId,
          }),
        (cause) => classifySettlementError('fail', cause)
      ),
  };
}

type ClaimedWorkflowStepOutcome =
  | { readonly status: 'completed' }
  | { readonly status: 'stale' }
  | {
      readonly error: WorkflowStepRetryableError;
      readonly status: 'retry';
    }
  | {
      readonly error: WorkflowStepTerminalError;
      readonly status: 'terminal';
    }
  | {
      readonly error: WorkflowStepPersistenceError;
      readonly status: 'persistence-failed';
    };

export function executeClaimedWorkflowStepEffect(
  input: ClaimInput & { readonly maximumRetries: number }
): Effect.Effect<
  ClaimedWorkflowStepOutcome,
  never,
  WorkflowStepStore | WorkflowStepExecutor
> {
  const attempt = Effect.gen(function* () {
    const store = yield* WorkflowStepStore;
    const executor = yield* WorkflowStepExecutor;
    const execution = yield* store.load(input);
    const result = yield* executor.execute(input.claim, execution);
    yield* store.complete({ ...input, result });
    return { status: 'completed' } as const;
  });

  return attempt.pipe(
    Effect.catchTags({
      WorkflowStepRetryableError: (error) =>
        settleRetryableFailure(input, error),
      WorkflowStepTerminalError: (error) => settleTerminalFailure(input, error),
      WorkflowStepClaimLostError: (error) => staleOutcome(input, error),
      WorkflowStepPersistenceError: (error) =>
        Effect.succeed({ status: 'persistence-failed', error } as const),
    })
  );
}

export async function runClaimedWorkflowStep(
  input: ClaimInput & { readonly maximumRetries: number },
  layer: Layer.Layer<WorkflowStepStore | WorkflowStepExecutor>
): Promise<'completed' | 'retry' | 'stale'> {
  const outcome = await Effect.runPromise(
    executeClaimedWorkflowStepEffect(input).pipe(Effect.provide(layer))
  );
  switch (outcome.status) {
    case 'completed':
    case 'retry':
    case 'stale':
      return outcome.status;
    case 'terminal':
      if (outcome.error.cause instanceof NonRetryableError) {
        throw outcome.error.cause;
      }
      throw Object.assign(new NonRetryableError(outcome.error.message), {
        cause: outcome.error.cause,
      });
    case 'persistence-failed':
      throw new Error(outcome.error.message, { cause: outcome.error });
  }
}

function settleRetryableFailure(
  input: ClaimInput & { readonly maximumRetries: number },
  error: WorkflowStepRetryableError
): Effect.Effect<ClaimedWorkflowStepOutcome, never, WorkflowStepStore> {
  if (input.claim.attempt > input.maximumRetries) {
    return settleTerminalFailure(
      input,
      new WorkflowStepTerminalError({
        cause: error,
        code: 'workflow_step_retries_exhausted',
        message: 'The workflow step exhausted its retry attempts.',
      })
    );
  }
  return Effect.gen(function* () {
    const store = yield* WorkflowStepStore;
    const now = yield* Clock.currentTimeMillis;
    yield* store.retry({
      ...input,
      code: error.code,
      message: error.message,
      retryAt: new Date(now + workflowStepRetryDelayMs(input.claim.attempt)),
    });
    return { status: 'retry', error } as const;
  }).pipe(
    Effect.catchTags({
      WorkflowStepClaimLostError: (claimLost) => staleOutcome(input, claimLost),
      WorkflowStepPersistenceError: (persistenceError) =>
        Effect.succeed({
          status: 'persistence-failed',
          error: persistenceError,
        } as const),
    })
  );
}

function settleTerminalFailure(
  input: ClaimInput,
  error: WorkflowStepTerminalError
): Effect.Effect<ClaimedWorkflowStepOutcome, never, WorkflowStepStore> {
  return Effect.gen(function* () {
    const store = yield* WorkflowStepStore;
    yield* store.fail({
      ...input,
      code: error.code,
      message: error.message,
    });
    return { status: 'terminal', error } as const;
  }).pipe(
    Effect.catchTags({
      WorkflowStepClaimLostError: (claimLost) => staleOutcome(input, claimLost),
      WorkflowStepPersistenceError: (persistenceError) =>
        Effect.succeed({
          status: 'persistence-failed',
          error: persistenceError,
        } as const),
    })
  );
}

function staleOutcome(
  input: ClaimInput,
  error: WorkflowStepClaimLostError
): Effect.Effect<{ readonly status: 'stale' }> {
  return Effect.logWarning('Ignored a stale workflow step claim.').pipe(
    Effect.annotateLogs({
      attempt: input.claim.attempt,
      claimId: input.claimId,
      operation: error.operation,
      runId: input.claim.runId,
      stepId: input.claim.stepId,
    }),
    Effect.as({ status: 'stale' } as const)
  );
}

export function runWorkflowStepStoreOperation<
  A,
  E extends WorkflowStepExecutionError,
>(
  operation: () => Promise<A>,
  classify: (cause: unknown) => E | undefined
): Effect.Effect<A, E> {
  return Effect.promise(operation).pipe(
    Effect.catchDefect((cause) => {
      const error = classify(cause);
      return error ? Effect.fail(error) : Effect.die(cause);
    }),
    Effect.retry({
      schedule: Schedule.exponential('50 millis'),
      times: 2,
      while: (error) => error instanceof WorkflowStepPersistenceError,
    })
  );
}

function classifyExecutionError(
  cause: unknown
): WorkflowStepRetryableError | WorkflowStepTerminalError {
  for (const error of errorChain(cause)) {
    if (
      error instanceof WorkflowStepRetryableError ||
      error instanceof WorkflowStepTerminalError
    ) {
      return error;
    }
    if (error instanceof NonRetryableError) {
      return new WorkflowStepTerminalError({
        cause: error,
        code: 'workflow_step_non_retryable',
        message: safeErrorMessage(
          error,
          'The workflow step cannot be retried.'
        ),
      });
    }
    if (error instanceof RetryableWorkerTaskError) {
      return new WorkflowStepRetryableError({
        cause: error,
        code: 'workflow_step_execution_failed',
        message: safeErrorMessage(error, 'The workflow step execution failed.'),
      });
    }
    if (error instanceof ConnectorError) {
      return error.retryable
        ? new WorkflowStepRetryableError({
            cause: error,
            code: `workflow_step_${error.code}`,
            message: safeErrorMessage(
              error,
              'The workflow step execution failed.'
            ),
          })
        : new WorkflowStepTerminalError({
            cause: error,
            code: `workflow_step_${error.code}`,
            message: safeErrorMessage(
              error,
              'The workflow step cannot be executed.'
            ),
          });
    }
    if (
      error instanceof ZodError ||
      error instanceof SqliteWorkflowRunValidationError ||
      error instanceof SqliteEnrichmentValidationError ||
      error instanceof SqliteWebhookValidationError
    ) {
      return new WorkflowStepTerminalError({
        cause: error,
        code: 'workflow_step_invalid',
        message: 'The workflow step configuration or data is invalid.',
      });
    }
    if (
      error instanceof SqliteWorkflowRunAccessError ||
      error instanceof SqliteEnrichmentAccessError ||
      error instanceof SqliteWebhookAccessError
    ) {
      return new WorkflowStepTerminalError({
        cause: error,
        code: 'workflow_step_not_accessible',
        message: 'The workflow step is not accessible.',
      });
    }
    if (
      error instanceof SqliteWorkflowRunConflictError ||
      error instanceof SqliteEnrichmentConflictError ||
      error instanceof SqliteWebhookConflictError
    ) {
      return new WorkflowStepTerminalError({
        cause: error,
        code: 'workflow_step_conflict',
        message: 'The workflow step conflicts with current durable state.',
      });
    }
    if (error instanceof SqliteConnectorRevokedError) {
      return new WorkflowStepTerminalError({
        cause: error,
        code: 'workflow_step_policy',
        message: 'The workflow step is blocked by connector policy.',
      });
    }
  }
  return new WorkflowStepTerminalError({
    cause,
    code: 'workflow_step_unexpected_defect',
    message:
      'The workflow step failed because of an unexpected internal defect.',
  });
}

function classifyLoadError(
  cause: unknown
):
  | WorkflowStepTerminalError
  | WorkflowStepClaimLostError
  | WorkflowStepPersistenceError
  | undefined {
  if (cause instanceof SqliteWorkflowStepClaimLostError) {
    return claimLost('load', cause);
  }
  if (cause instanceof SqliteWorkflowRunConflictError) {
    return new WorkflowStepTerminalError({
      cause,
      code: 'workflow_step_conflict',
      message: 'The workflow step conflicts with current durable state.',
    });
  }
  if (cause instanceof SqliteWorkflowRunValidationError) {
    return new WorkflowStepTerminalError({
      cause,
      code: 'workflow_step_invalid',
      message: 'The workflow step configuration or data is invalid.',
    });
  }
  if (cause instanceof SqliteWorkflowRunAccessError) {
    return new WorkflowStepTerminalError({
      cause,
      code: 'workflow_step_not_accessible',
      message: 'The workflow step is not accessible.',
    });
  }
  return persistenceFailure('load', cause);
}

function classifyCompletionError(
  cause: unknown
):
  | WorkflowStepTerminalError
  | WorkflowStepClaimLostError
  | WorkflowStepPersistenceError
  | undefined {
  if (cause instanceof SqliteWorkflowRunValidationError) {
    return new WorkflowStepTerminalError({
      cause,
      code: 'workflow_step_invalid',
      message: 'The workflow step output is invalid.',
    });
  }
  return classifySettlementError('complete', cause);
}

function classifySettlementError(
  operation: Exclude<WorkflowStepStoreOperation, 'load'>,
  cause: unknown
): WorkflowStepClaimLostError | WorkflowStepPersistenceError | undefined {
  if (
    cause instanceof SqliteWorkflowRunConflictError ||
    cause instanceof SqliteWorkflowRunAccessError
  ) {
    return claimLost(operation, cause);
  }
  return persistenceFailure(operation, cause);
}

function claimLost(
  operation: WorkflowStepStoreOperation,
  cause: unknown
): WorkflowStepClaimLostError {
  return new WorkflowStepClaimLostError({
    cause,
    message: 'The workflow step claim is no longer current.',
    operation,
  });
}

function persistenceFailure(
  operation: WorkflowStepStoreOperation,
  cause: unknown
): WorkflowStepPersistenceError | undefined {
  return isTransientPersistenceFailure(cause)
    ? new WorkflowStepPersistenceError({
        cause,
        message: `The workflow step ${operation} operation could not be persisted.`,
        operation,
      })
    : undefined;
}

function isTransientPersistenceFailure(cause: unknown): boolean {
  const chain = errorChain(cause);
  return chain.some((error) => {
    const code = (error as { code?: unknown }).code;
    if (code === 'SERVER_ERROR') {
      return chain.some((candidate) => {
        const status = (candidate as { status?: unknown }).status;
        return (
          typeof status === 'number' &&
          (status === 429 || (status >= 500 && status <= 599))
        );
      });
    }
    return (
      typeof code === 'string' &&
      (code === 'HRANA_CLOSED_ERROR' ||
        code === 'HRANA_WEBSOCKET_ERROR' ||
        code === 'SQLITE_BUSY' ||
        code.startsWith('SQLITE_BUSY_') ||
        code === 'SQLITE_LOCKED' ||
        code.startsWith('SQLITE_LOCKED_'))
    );
  });
}

function errorChain(cause: unknown): unknown[] {
  const chain: unknown[] = [];
  const seen = new Set<unknown>();
  let current = cause;
  while (
    current &&
    (typeof current === 'object' || typeof current === 'function') &&
    !seen.has(current) &&
    chain.length < 8
  ) {
    seen.add(current);
    chain.push(current);
    current = (current as { cause?: unknown }).cause;
  }
  return chain;
}

function workflowStepRetryDelayMs(attempt: number): number {
  return Math.min(30_000, 1_000 * 2 ** Math.max(0, attempt - 1));
}

function safeErrorMessage(cause: Error, fallback: string): string {
  const message = cause.message.trim();
  return message || fallback;
}
