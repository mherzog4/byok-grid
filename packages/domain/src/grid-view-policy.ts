import { z } from 'zod';
import type { CellValue, CellValueType } from './cell-values';

export const MAXIMUM_SAVED_GRID_VIEWS_PER_TABLE = 50;
export const MAXIMUM_GRID_VIEW_FILTERS = 12;
export const MAXIMUM_GRID_VIEW_FILTER_DEPTH = 3;
export const MAXIMUM_GRID_VIEW_GROUP_CHILDREN = 8;

const gridViewNameSchema = z
  .string()
  .transform((value) => value.trim().normalize('NFKC'))
  .pipe(
    z
      .string()
      .min(1)
      .max(80)
      .refine(
        (value) => !/[\u0000-\u001f\u007f]/u.test(value),
        'View names cannot contain control characters.'
      )
  );

const columnIdSchema = z.string().uuid();

const emptyFilterSchema = z.strictObject({
  columnId: columnIdSchema,
  operator: z.enum(['is_empty', 'is_not_empty']),
});

const textFilterSchema = z.strictObject({
  columnId: columnIdSchema,
  operator: z.enum(['text_contains', 'text_equals']),
  value: z.string().max(4_096),
});

const numberFilterSchema = z.strictObject({
  columnId: columnIdSchema,
  operator: z.enum(['number_equals', 'number_gt', 'number_lt']),
  value: z.number().finite(),
});

const booleanFilterSchema = z.strictObject({
  columnId: columnIdSchema,
  operator: z.literal('boolean_is'),
  value: z.boolean(),
});

const timestampFilterSchema = z.strictObject({
  columnId: columnIdSchema,
  operator: z.enum(['timestamp_after', 'timestamp_before']),
  value: z.iso.datetime(),
});

const statusFilterSchema = z.strictObject({
  columnId: columnIdSchema,
  operator: z.literal('status_is'),
  value: z.enum([
    'idle',
    'queued',
    'running',
    'succeeded',
    'failed',
    'stale',
    'cancelled',
  ]),
});

export const gridViewFilterSchema = z.discriminatedUnion('operator', [
  emptyFilterSchema,
  textFilterSchema,
  numberFilterSchema,
  booleanFilterSchema,
  timestampFilterSchema,
  statusFilterSchema,
]);

export type GridViewFilter = z.infer<typeof gridViewFilterSchema>;
export type GridViewFilterNode = GridViewFilter | GridViewFilterGroup;
export interface GridViewFilterGroup {
  children: ReadonlyArray<GridViewFilterNode>;
  combinator: 'and' | 'or';
}

/** Cell execution status available to local grid filter evaluation. */
export type GridViewFilterCellStatus = Extract<
  GridViewFilter,
  { operator: 'status_is' }
>['value'];

/** Portable cell data required to evaluate a grid filter without persistence. */
export interface GridViewFilterCell {
  /** Current cell execution status. */
  readonly status: GridViewFilterCellStatus;
  /** Current portable cell value. */
  readonly value: CellValue;
}

/** Cells keyed by portable column ID for local grid filter evaluation. */
export type GridViewFilterCells = Readonly<
  Record<string, GridViewFilterCell | undefined>
>;

const recursiveGridViewFilterGroupSchema: z.ZodType<GridViewFilterGroup> =
  z.lazy(() =>
    z.strictObject({
      children: z
        .array(
          z.union([gridViewFilterSchema, recursiveGridViewFilterGroupSchema])
        )
        .max(MAXIMUM_GRID_VIEW_GROUP_CHILDREN),
      combinator: z.enum(['and', 'or']),
    })
  );

export const gridViewFilterTreeSchema =
  recursiveGridViewFilterGroupSchema.superRefine((tree, context) => {
    let predicateCount = 0;
    const visit = (group: GridViewFilterGroup, depth: number) => {
      if (depth > MAXIMUM_GRID_VIEW_FILTER_DEPTH) {
        context.addIssue({
          code: 'custom',
          message: `Filter groups cannot be deeper than ${MAXIMUM_GRID_VIEW_FILTER_DEPTH} levels.`,
        });
        return;
      }
      if (depth > 1 && group.children.length === 0) {
        context.addIssue({
          code: 'custom',
          message: 'Nested filter groups cannot be empty.',
        });
      }
      for (const child of group.children) {
        if (isGridViewFilterGroup(child)) visit(child, depth + 1);
        else predicateCount += 1;
      }
    };
    visit(tree, 1);
    if (predicateCount > MAXIMUM_GRID_VIEW_FILTERS) {
      context.addIssue({
        code: 'custom',
        message: `A view can contain at most ${MAXIMUM_GRID_VIEW_FILTERS} filters.`,
      });
    }
  });

const legacyGridViewFiltersSchema = z
  .array(gridViewFilterSchema)
  .max(5)
  .transform((children): GridViewFilterGroup => ({
    combinator: 'and',
    children,
  }));

export const persistedGridViewFilterTreeSchema = z.union([
  gridViewFilterTreeSchema,
  legacyGridViewFiltersSchema,
]);

export const gridViewSortSchema = z.strictObject({
  columnId: columnIdSchema,
  direction: z.enum(['asc', 'desc']),
});

const canonicalSavedGridViewRequestSchema = z.strictObject({
  filterTree: gridViewFilterTreeSchema,
  name: gridViewNameSchema,
  sort: gridViewSortSchema.nullable(),
});

const legacySavedGridViewRequestSchema = z
  .strictObject({
    filters: z.array(gridViewFilterSchema).max(5),
    name: gridViewNameSchema,
    sort: gridViewSortSchema.nullable(),
  })
  .transform(({ filters, ...request }) => ({
    ...request,
    filterTree: { children: filters, combinator: 'and' as const },
  }));

export const savedGridViewRequestSchema = z.union([
  canonicalSavedGridViewRequestSchema,
  legacySavedGridViewRequestSchema,
]);

export type GridViewSort = z.infer<typeof gridViewSortSchema>;
export type SavedGridViewRequest = z.infer<typeof savedGridViewRequestSchema>;
export type SavedGridViewRequestInput = z.input<
  typeof savedGridViewRequestSchema
>;

export function isGridViewFilterGroup(
  node: GridViewFilterNode
): node is GridViewFilterGroup {
  return 'combinator' in node;
}

export function gridViewFilterLeaves(
  group: GridViewFilterGroup
): GridViewFilter[] {
  return group.children.flatMap((child) =>
    isGridViewFilterGroup(child) ? gridViewFilterLeaves(child) : [child]
  );
}

export function normalizeGridViewFilterTree(
  value: unknown
): GridViewFilterGroup {
  return persistedGridViewFilterTreeSchema.parse(value);
}

export function filterOperatorRequiresValue(
  operator: GridViewFilter['operator']
): boolean {
  return operator !== 'is_empty' && operator !== 'is_not_empty';
}

export function gridViewFilterAcceptsValueType(
  filter: GridViewFilter,
  valueType: CellValueType
): boolean {
  const expectedType = filter.operator.split('_')[0];
  return (
    expectedType === 'is' ||
    expectedType === 'status' ||
    expectedType === valueType
  );
}

/**
 * Evaluates a canonical grid filter tree with the same value semantics as the
 * SQLite grid query adapter.
 */
export function matchesGridViewFilterTree(
  filterTree: GridViewFilterGroup,
  cells: GridViewFilterCells
): boolean {
  if (filterTree.children.length === 0) return true;
  const results = filterTree.children.map((child) =>
    isGridViewFilterGroup(child)
      ? matchesGridViewFilterTree(child, cells)
      : matchesGridViewFilter(child, cells[child.columnId])
  );
  return filterTree.combinator === 'and'
    ? results.every(Boolean)
    : results.some(Boolean);
}

function matchesGridViewFilter(
  filter: GridViewFilter,
  cell: GridViewFilterCell | undefined
): boolean {
  switch (filter.operator) {
    case 'is_empty':
      return cell === undefined || cell.value.type === 'empty';
    case 'is_not_empty':
      return cell !== undefined && cell.value.type !== 'empty';
    case 'text_contains':
      return (
        cell?.value.type === 'text' &&
        sqliteLower(cell.value.value).includes(sqliteLower(filter.value))
      );
    case 'text_equals':
      return (
        cell?.value.type === 'text' &&
        sqliteLower(cell.value.value) === sqliteLower(filter.value)
      );
    case 'number_equals':
      return cell?.value.type === 'number' && cell.value.value === filter.value;
    case 'number_gt':
      return cell?.value.type === 'number' && cell.value.value > filter.value;
    case 'number_lt':
      return cell?.value.type === 'number' && cell.value.value < filter.value;
    case 'boolean_is':
      return (
        cell?.value.type === 'boolean' && cell.value.value === filter.value
      );
    case 'timestamp_after':
      return (
        cell?.value.type === 'timestamp' &&
        Date.parse(cell.value.value) > Date.parse(filter.value)
      );
    case 'timestamp_before':
      return (
        cell?.value.type === 'timestamp' &&
        Date.parse(cell.value.value) < Date.parse(filter.value)
      );
    case 'status_is':
      return cell?.status === filter.value;
  }
}

function sqliteLower(value: string): string {
  return value.replace(/[A-Z]/gu, (character) => character.toLowerCase());
}
