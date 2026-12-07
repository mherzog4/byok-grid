import { createMachine, transition } from 'xstate';

/** Durable workflow step states shared by real runs and local simulation. */
export type WorkflowStepState =
  | 'blocked'
  | 'ready'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'cancelled';

/** Events that can change a durable workflow step state. */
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

/** Returns the next workflow step state, or `null` for an invalid event. */
export function transitionWorkflowStepState(
  state: WorkflowStepState,
  event: WorkflowStepEvent
): WorkflowStepState | null {
  const snapshot = workflowStepTransitionMachine.resolveState({ value: state });
  const transitionEvent = { type: event };
  if (!snapshot.can(transitionEvent)) return null;
  const [nextSnapshot] = transition(
    workflowStepTransitionMachine,
    snapshot,
    transitionEvent
  );
  return workflowStepState(nextSnapshot.value);
}

/** Reports whether a workflow step event is valid from the supplied state. */
export function canWorkflowStepTransition(
  state: WorkflowStepState,
  event: WorkflowStepEvent
): boolean {
  return transitionWorkflowStepState(state, event) !== null;
}

function workflowStepState(value: unknown): WorkflowStepState {
  if (
    value === 'blocked' ||
    value === 'ready' ||
    value === 'running' ||
    value === 'succeeded' ||
    value === 'failed' ||
    value === 'skipped' ||
    value === 'cancelled'
  ) {
    return value;
  }
  throw new Error('The workflow step machine returned an unknown state.');
}
