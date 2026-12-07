import { describe, expect, it } from 'vitest';
import {
  canWorkflowStepTransition,
  transitionWorkflowStepState,
  type WorkflowStepEvent,
  type WorkflowStepState,
} from './workflow-step-transition';

const transitionResults: Partial<
  Record<`${WorkflowStepState}:${WorkflowStepEvent}`, WorkflowStepState>
> = {
  'blocked:ACTIVATE': 'ready',
  'blocked:SKIP': 'skipped',
  'blocked:CANCEL': 'cancelled',
  'ready:CLAIM': 'running',
  'ready:CANCEL': 'cancelled',
  'running:RECLAIM': 'running',
  'running:COMPLETE': 'succeeded',
  'running:RETRY': 'ready',
  'running:FAIL': 'failed',
  'running:CANCEL': 'cancelled',
};

const transitionMatrix = {
  blocked: {
    ACTIVATE: true,
    CLAIM: false,
    RECLAIM: false,
    COMPLETE: false,
    RETRY: false,
    FAIL: false,
    SKIP: true,
    CANCEL: true,
  },
  ready: {
    ACTIVATE: false,
    CLAIM: true,
    RECLAIM: false,
    COMPLETE: false,
    RETRY: false,
    FAIL: false,
    SKIP: false,
    CANCEL: true,
  },
  running: {
    ACTIVATE: false,
    CLAIM: false,
    RECLAIM: true,
    COMPLETE: true,
    RETRY: true,
    FAIL: true,
    SKIP: false,
    CANCEL: true,
  },
  succeeded: {
    ACTIVATE: false,
    CLAIM: false,
    RECLAIM: false,
    COMPLETE: false,
    RETRY: false,
    FAIL: false,
    SKIP: false,
    CANCEL: false,
  },
  failed: {
    ACTIVATE: false,
    CLAIM: false,
    RECLAIM: false,
    COMPLETE: false,
    RETRY: false,
    FAIL: false,
    SKIP: false,
    CANCEL: false,
  },
  skipped: {
    ACTIVATE: false,
    CLAIM: false,
    RECLAIM: false,
    COMPLETE: false,
    RETRY: false,
    FAIL: false,
    SKIP: false,
    CANCEL: false,
  },
  cancelled: {
    ACTIVATE: false,
    CLAIM: false,
    RECLAIM: false,
    COMPLETE: false,
    RETRY: false,
    FAIL: false,
    SKIP: false,
    CANCEL: false,
  },
} satisfies Record<WorkflowStepState, Record<WorkflowStepEvent, boolean>>;

function typedEntries<const Value extends Record<string, unknown>>(
  value: Value
): Array<{ [Key in keyof Value]: [Key, Value[Key]] }[keyof Value]> {
  // SAFETY: Object.entries preserves this string-keyed record's own keys and corresponding values.
  return Object.entries(value) as Array<
    {
      [Key in keyof Value]: [Key, Value[Key]];
    }[keyof Value]
  >;
}

describe('workflow step transitions', () => {
  it('restores every durable state and accepts only the 10 defined transitions', () => {
    for (const [state, events] of typedEntries(transitionMatrix)) {
      for (const [event, accepted] of typedEntries(events)) {
        const expected = transitionResults[`${state}:${event}`] ?? null;
        expect(
          transitionWorkflowStepState(state, event),
          `${state} + ${event}`
        ).toBe(expected);
        expect(
          canWorkflowStepTransition(state, event),
          `${state} + ${event}`
        ).toBe(accepted);
      }
    }
  });
});
