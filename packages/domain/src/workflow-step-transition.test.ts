import { describe, expect, it } from 'vitest';
import {
  canWorkflowStepTransition,
  type WorkflowStepEvent,
  type WorkflowStepState,
} from './workflow-step-transition';

const states = [
  'blocked',
  'ready',
  'running',
  'succeeded',
  'failed',
  'skipped',
  'cancelled',
] as const satisfies readonly WorkflowStepState[];

const events = [
  'ACTIVATE',
  'CLAIM',
  'RECLAIM',
  'COMPLETE',
  'RETRY',
  'FAIL',
  'SKIP',
  'CANCEL',
] as const satisfies readonly WorkflowStepEvent[];

const accepted = new Set<string>([
  'blocked:ACTIVATE',
  'blocked:SKIP',
  'blocked:CANCEL',
  'ready:CLAIM',
  'ready:CANCEL',
  'running:RECLAIM',
  'running:COMPLETE',
  'running:RETRY',
  'running:FAIL',
  'running:CANCEL',
]);

describe('workflow step transitions', () => {
  it('restores every durable state and accepts only the 10 defined transitions', () => {
    for (const state of states) {
      for (const event of events) {
        expect(
          canWorkflowStepTransition(state, event),
          `${state} + ${event}`
        ).toBe(accepted.has(`${state}:${event}`));
      }
    }
  });
});
