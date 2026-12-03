import { createMachine } from 'xstate';

export type WorkflowStepState =
  | 'blocked'
  | 'ready'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'cancelled';

export type WorkflowStepEvent =
  | 'ACTIVATE'
  | 'CLAIM'
  | 'RECLAIM'
  | 'COMPLETE'
  | 'RETRY'
  | 'FAIL'
  | 'SKIP'
  | 'CANCEL';

type WorkflowStepTransitionEvent = { type: WorkflowStepEvent };

const workflowStepTransitionMachine = createMachine({
  types: {} as { events: WorkflowStepTransitionEvent },
  initial: 'blocked',
  states: {
    blocked: {
      on: {
        ACTIVATE: 'ready',
        SKIP: 'skipped',
        CANCEL: 'cancelled',
      },
    },
    ready: {
      on: {
        CLAIM: 'running',
        CANCEL: 'cancelled',
      },
    },
    running: {
      on: {
        RECLAIM: 'running',
        COMPLETE: 'succeeded',
        RETRY: 'ready',
        FAIL: 'failed',
        CANCEL: 'cancelled',
      },
    },
    succeeded: {},
    failed: {},
    skipped: {},
    cancelled: {},
  },
});

export function canWorkflowStepTransition(
  state: WorkflowStepState,
  event: WorkflowStepEvent
): boolean {
  return workflowStepTransitionMachine
    .resolveState({ value: state })
    .can({ type: event });
}
