import { z } from 'zod';
import { entityIdSchema } from './identifiers';

/** Optional per-column gate: a row runs (and spends) only when this holds. */
export const runConditionSchema = z
  .strictObject({
    columnId: entityIdSchema,
    operator: z.enum([
      'is_not_empty',
      'is_empty',
      'equals',
      'not_equals',
      'contains',
    ]),
    value: z.string().max(500).default(''),
  })
  .superRefine((condition, context) => {
    const needsValue = !['is_empty', 'is_not_empty'].includes(
      condition.operator
    );
    if (needsValue && condition.value.trim() === '') {
      context.addIssue({
        code: 'custom',
        message: 'This operator needs a value.',
        path: ['value'],
      });
    }
  });

export type RunCondition = z.infer<typeof runConditionSchema>;

/** `cellText` is the source cell as text, or null when the cell is empty. Comparison ignores case. */
export function evaluateRunCondition(
  condition: RunCondition,
  cellText: string | null
): boolean {
  const actual = cellText?.trim().toLowerCase() ?? '';
  const expected = condition.value.trim().toLowerCase();
  switch (condition.operator) {
    case 'is_empty':
      return actual === '';
    case 'is_not_empty':
      return actual !== '';
    case 'equals':
      return actual === expected;
    case 'not_equals':
      return actual !== expected;
    case 'contains':
      return actual.includes(expected);
  }
}
