import { describe, expect, it } from 'vitest';
import {
  gridViewFilterLeaves,
  MAXIMUM_GRID_VIEW_GROUP_CHILDREN,
  MAXIMUM_GRID_VIEW_FILTERS,
  normalizeGridViewFilterTree,
  filterOperatorRequiresValue,
  matchesGridViewFilterTree,
  savedGridViewRequestSchema,
} from './grid-view-policy';

describe('saved grid view policy', () => {
  it('normalizes names and preserves typed filters', () => {
    const parsed = savedGridViewRequestSchema.parse({
      filterTree: {
        children: [
          {
            columnId: '11111111-1111-4111-8111-111111111111',
            operator: 'number_gt',
            value: 42,
          },
        ],
        combinator: 'and',
      },
      name: '  Qualified leads  ',
      sort: {
        columnId: '22222222-2222-4222-8222-222222222222',
        direction: 'desc',
      },
    });

    expect(parsed.name).toBe('Qualified leads');
    expect(gridViewFilterLeaves(parsed.filterTree)[0]).toMatchObject({
      operator: 'number_gt',
      value: 42,
    });
  });

  it('bounds nested filters by total predicates and depth', () => {
    const filters = Array.from(
      { length: MAXIMUM_GRID_VIEW_FILTERS + 1 },
      (_, index) => ({
        columnId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        operator: 'is_not_empty' as const,
      })
    );
    expect(
      savedGridViewRequestSchema.safeParse({
        filterTree: { children: filters, combinator: 'or' },
        name: 'Too broad',
        sort: null,
      }).success
    ).toBe(false);

    const columnId = '11111111-1111-4111-8111-111111111111';
    expect(
      savedGridViewRequestSchema.safeParse({
        filterTree: {
          children: [
            {
              children: [
                {
                  children: [
                    {
                      children: [{ columnId, operator: 'is_empty' }],
                      combinator: 'and',
                    },
                  ],
                  combinator: 'and',
                },
              ],
              combinator: 'and',
            },
          ],
          combinator: 'and',
        },
        name: 'Too deep',
        sort: null,
      }).success
    ).toBe(false);
  });

  it('bounds each group fanout and rejects empty nested groups', () => {
    const filters = Array.from(
      { length: MAXIMUM_GRID_VIEW_GROUP_CHILDREN + 1 },
      (_, index) => ({
        columnId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        operator: 'is_not_empty' as const,
      })
    );
    expect(
      savedGridViewRequestSchema.safeParse({
        filterTree: { children: filters, combinator: 'or' },
        name: 'Too wide',
        sort: null,
      }).success
    ).toBe(false);

    expect(
      savedGridViewRequestSchema.safeParse({
        filterTree: {
          children: [{ children: [], combinator: 'and' }],
          combinator: 'and',
        },
        name: 'Empty nested group',
        sort: null,
      }).success
    ).toBe(false);
  });

  it('upgrades legacy flat filters to a canonical AND group', () => {
    const columnId = '11111111-1111-4111-8111-111111111111';
    expect(
      normalizeGridViewFilterTree([{ columnId, operator: 'is_not_empty' }])
    ).toEqual({
      children: [{ columnId, operator: 'is_not_empty' }],
      combinator: 'and',
    });
  });

  it('identifies operators that need an authored value', () => {
    expect(filterOperatorRequiresValue('is_empty')).toBe(false);
    expect(filterOperatorRequiresValue('text_contains')).toBe(true);
  });

  it.each([
    [
      { operator: 'is_empty' as const },
      {
        status: 'idle' as const,
        value: { type: 'empty' as const, value: null },
      },
    ],
    [
      { operator: 'is_not_empty' as const },
      {
        status: 'idle' as const,
        value: { type: 'text' as const, value: 'Acme' },
      },
    ],
    [
      { operator: 'text_contains' as const, value: 'CME' },
      {
        status: 'idle' as const,
        value: { type: 'text' as const, value: 'Acme' },
      },
    ],
    [
      { operator: 'text_equals' as const, value: 'ACME' },
      {
        status: 'idle' as const,
        value: { type: 'text' as const, value: 'Acme' },
      },
    ],
    [
      { operator: 'number_equals' as const, value: 42 },
      {
        status: 'idle' as const,
        value: { type: 'number' as const, value: 42 },
      },
    ],
    [
      { operator: 'number_gt' as const, value: 41 },
      {
        status: 'idle' as const,
        value: { type: 'number' as const, value: 42 },
      },
    ],
    [
      { operator: 'number_lt' as const, value: 43 },
      {
        status: 'idle' as const,
        value: { type: 'number' as const, value: 42 },
      },
    ],
    [
      { operator: 'boolean_is' as const, value: true },
      {
        status: 'idle' as const,
        value: { type: 'boolean' as const, value: true },
      },
    ],
    [
      {
        operator: 'timestamp_after' as const,
        value: '2026-01-01T00:00:00.000Z',
      },
      {
        status: 'idle' as const,
        value: {
          type: 'timestamp' as const,
          value: '2026-01-02T00:00:00.000Z',
        },
      },
    ],
    [
      {
        operator: 'timestamp_before' as const,
        value: '2026-01-03T00:00:00.000Z',
      },
      {
        status: 'idle' as const,
        value: {
          type: 'timestamp' as const,
          value: '2026-01-02T00:00:00.000Z',
        },
      },
    ],
    [
      { operator: 'status_is' as const, value: 'succeeded' as const },
      {
        status: 'succeeded' as const,
        value: { type: 'empty' as const, value: null },
      },
    ],
  ])('matches SQLite semantics for $operator', (filter, cell) => {
    const columnId = '11111111-1111-4111-8111-111111111111';
    expect(
      matchesGridViewFilterTree(
        {
          children: [{ columnId, ...filter }],
          combinator: 'and',
        },
        { [columnId]: cell }
      )
    ).toBe(true);
  });

  it('treats an empty root filter as matching every row', () => {
    expect(
      matchesGridViewFilterTree({ children: [], combinator: 'or' }, {})
    ).toBe(true);
  });

  it('evaluates nested AND and OR groups', () => {
    const textColumnId = '11111111-1111-4111-8111-111111111111';
    const numberColumnId = '22222222-2222-4222-8222-222222222222';
    const filterTree = {
      children: [
        {
          columnId: textColumnId,
          operator: 'text_equals' as const,
          value: 'Acme',
        },
        {
          children: [
            {
              columnId: numberColumnId,
              operator: 'number_gt' as const,
              value: 100,
            },
            {
              columnId: numberColumnId,
              operator: 'number_lt' as const,
              value: 10,
            },
          ],
          combinator: 'or' as const,
        },
      ],
      combinator: 'and' as const,
    };
    const cells = {
      [numberColumnId]: {
        status: 'idle' as const,
        value: { type: 'number' as const, value: 5 },
      },
      [textColumnId]: {
        status: 'idle' as const,
        value: { type: 'text' as const, value: 'ACME' },
      },
    };

    expect(matchesGridViewFilterTree(filterTree, cells)).toBe(true);
    expect(matchesGridViewFilterTree(filterTree, {})).toBe(false);
  });
});
