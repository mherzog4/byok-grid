import {
  claimSqliteWorkflowSteps,
  getSqliteWorkflowRunClaimState,
} from '@byok-grid/db';
import type { WorkflowRunDispatchInput } from '@byok-grid/domain';
import { Layer } from 'effect';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { workflowDb } from './database';
import {
  makeWorkflowStepExecutorLayer,
  makeWorkflowStepStoreLayer,
  runClaimedWorkflowStep,
} from './workflow-step-execution';
export const MAXIMUM_WORKFLOW_RUN_RETRIES = 2;

export async function executeWorkflowRun(input: WorkflowRunDispatchInput) {
  let completedSteps = 0;
  for (;;) {
    const claimId = randomUUID();
    const [claim] = await claimSqliteWorkflowSteps(workflowDb, {
      claimId,
      limit: 1,
      runId: input.runId,
      workspaceId: input.workspaceId,
    });
    if (!claim) {
      const claimState = await getSqliteWorkflowRunClaimState(workflowDb, {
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
      await delay(Math.max(25, claimState.nextClaimAt.getTime() - Date.now()));
      continue;
    }

    const status = await runClaimedWorkflowStep(
      { claim, claimId, maximumRetries: MAXIMUM_WORKFLOW_RUN_RETRIES },
      Layer.merge(
        makeWorkflowStepStoreLayer(workflowDb),
        makeWorkflowStepExecutorLayer(workflowDb)
      )
    );
    if (status === 'completed') completedSteps += 1;
  }
}
