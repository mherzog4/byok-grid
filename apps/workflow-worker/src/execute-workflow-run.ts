import {
  claimSqliteWorkflowSteps,
  getSqliteWorkflowRunClaimState,
  scheduleSqliteWorkflowRunWake,
  type SqliteDatabase,
} from '@byok-table/db';
import type { WorkflowRunDispatchInput } from '@byok-table/domain';
import { Layer } from 'effect';
import { randomUUID } from 'node:crypto';
import { workflowDb } from './database';
import {
  makeWorkflowStepExecutorLayer,
  makeWorkflowStepStoreLayer,
  runClaimedWorkflowStep,
} from './workflow-step-execution';

export const MAXIMUM_WORKFLOW_RUN_RETRIES = 2;

export function executeWorkflowRun(input: WorkflowRunDispatchInput) {
  return executeWorkflowRunWithDatabase(workflowDb, input);
}

export async function executeWorkflowRunWithDatabase(
  db: SqliteDatabase,
  input: WorkflowRunDispatchInput
) {
  let completedSteps = 0;
  const layer = Layer.merge(
    makeWorkflowStepStoreLayer(db),
    makeWorkflowStepExecutorLayer(db)
  );

  for (;;) {
    const claimId = randomUUID();
    const [claim] = await claimSqliteWorkflowSteps(db, {
      claimId,
      limit: 1,
      runId: input.runId,
      workspaceId: input.workspaceId,
    });
    if (!claim) {
      const claimState = await getSqliteWorkflowRunClaimState(db, {
        runId: input.runId,
        workspaceId: input.workspaceId,
      });
      if (claimState.status === 'drained') {
        return {
          completedSteps,
          runId: input.runId,
          status: 'drained' as const,
        };
      }
      await scheduleSqliteWorkflowRunWake(db, {
        runId: input.runId,
        wakeAt: claimState.nextClaimAt,
        workspaceId: input.workspaceId,
      });
      return {
        completedSteps,
        nextClaimAt: claimState.nextClaimAt.toISOString(),
        runId: input.runId,
        status: 'pending' as const,
      };
    }

    const status = await runClaimedWorkflowStep(
      { claim, claimId, maximumRetries: MAXIMUM_WORKFLOW_RUN_RETRIES },
      layer
    );
    if (status === 'completed') completedSteps += 1;
  }
}
