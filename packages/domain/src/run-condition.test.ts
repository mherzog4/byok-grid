import { describe, expect, it } from 'vitest';
import { evaluateRunCondition, runConditionSchema } from './run-condition';

const columnId = '11111111-1111-4111-8111-111111111111';

describe('run conditions', () => {
  it('compares case-insensitively and treats empty cells as empty', () => {
    const condition = (operator: string, value = '') =>
      runConditionSchema.parse({ columnId, operator, value });
    expect(evaluateRunCondition(condition('is_not_empty'), null)).toBe(false);
    expect(evaluateRunCondition(condition('is_empty'), '  ')).toBe(true);
    expect(evaluateRunCondition(condition('equals', 'B2B'), ' b2b ')).toBe(
      true
    );
    expect(evaluateRunCondition(condition('not_equals', 'B2B'), 'B2C')).toBe(
      true
    );
    expect(
      evaluateRunCondition(condition('contains', 'corp'), 'Acme Corp')
    ).toBe(true);
    expect(evaluateRunCondition(condition('contains', 'corp'), null)).toBe(
      false
    );
  });

  it('requires a value for comparison operators', () => {
    expect(
      runConditionSchema.safeParse({ columnId, operator: 'equals' }).success
    ).toBe(false);
  });
});
