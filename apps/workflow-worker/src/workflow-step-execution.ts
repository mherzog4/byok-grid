import {
  completeSqliteWorkflowStep,
  failSqliteWorkflowStep,
  getClaimedSqliteWorkflowStepExecution,
  retrySqliteWorkflowStep,
  SqliteWorkflowRunAccessError,
  SqliteWorkflowRunConflictError,
  SqliteWorkflowRunValidationError,
  type SqliteClaimedWorkflowStep,
  type SqliteClaimedWorkflowStepExecution,
  type SqliteDatabase,
} from '@byok-grid/db';
import { NonRetryableError } from '@hatchet-dev/typescript-sdk/v1';
import { Clock, Context, Data, Effect, Layer } from 'effect';
import { setTimeout as delay } from 'node:timers/promises';
import { ZodError } from 'zod';
import {
  executeClaimedWorkflowStep,
  type WorkflowStepResult,
} from './execute-step';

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

export function makeWorkflowStepExecutorLayer(db: SqliteDatabase) {
  return Layer.succeed(WorkflowStepExecutor, {
    execute: (claim, execution) =>
      Effect.tryPromise({
        try: () => executeClaimedWorkflowStep(db, claim, execution),
        catch: classifyExecutionError,
      }),
  });
}

export function makeWorkflowStepStore(
  db: SqliteDatabase
): WorkflowStepStoreService {
  return {
    load: ({ claim, claimId }) =>
      runStoreOperation(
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
      runStoreOperation(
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
      runStoreOperation(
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
      runStoreOperation(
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
      throw new NonRetryableError(outcome.error.message);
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
      retryAt: new Date(now),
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

function runStoreOperation<A, E extends WorkflowStepExecutionError>(
  operation: () => Promise<A>,
  classify: (cause: unknown) => E
): Effect.Effect<A, E> {
  return Effect.tryPromise({
    try: async () => {
      for (let attempt = 1; ; attempt += 1) {
        try {
          return await operation();
        } catch (cause) {
          const error = classify(cause);
          if (
            !(error instanceof WorkflowStepPersistenceError) ||
            attempt >= 3
          ) {
            throw error;
          }
          await delay(50 * 2 ** (attempt - 1));
        }
      }
    },
    catch: (cause) =>
      isWorkflowStepExecutionError(cause) ? (cause as E) : classify(cause),
  });
}

function isWorkflowStepExecutionError(
  cause: unknown
): cause is WorkflowStepExecutionError {
  return (
    cause instanceof WorkflowStepRetryableError ||
    cause instanceof WorkflowStepTerminalError ||
    cause instanceof WorkflowStepClaimLostError ||
    cause instanceof WorkflowStepPersistenceError
  );
}

function classifyExecutionError(
  cause: unknown
): WorkflowStepRetryableError | WorkflowStepTerminalError {
  if (
    cause instanceof WorkflowStepRetryableError ||
    cause instanceof WorkflowStepTerminalError
  ) {
    return cause;
  }
  if (cause instanceof NonRetryableError) {
    return new WorkflowStepTerminalError({
      cause,
      code: 'workflow_step_non_retryable',
      message: safeErrorMessage(cause, 'The workflow step cannot be retried.'),
    });
  }
  if (
    cause instanceof ZodError ||
    cause instanceof SqliteWorkflowRunValidationError
  ) {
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
  return new WorkflowStepRetryableError({
    cause,
    code: 'workflow_step_execution_failed',
    message: 'The workflow step execution failed.',
  });
}

function classifyLoadError(
  cause: unknown
):
  | WorkflowStepTerminalError
  | WorkflowStepClaimLostError
  | WorkflowStepPersistenceError {
  if (cause instanceof SqliteWorkflowRunConflictError) {
    return claimLost('load', cause);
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
  | WorkflowStepPersistenceError {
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
): WorkflowStepClaimLostError | WorkflowStepPersistenceError {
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
): WorkflowStepPersistenceError {
  return new WorkflowStepPersistenceError({
    cause,
    message: `The workflow step ${operation} operation could not be persisted.`,
    operation,
  });
}

function safeErrorMessage(cause: Error, fallback: string): string {
  const message = cause.message.trim();
  return message || fallback;
}
