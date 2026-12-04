import type { GridSnapshot } from '@byok-grid/db';

/** One direct-link request to focus a row in a specific table. */
export interface GridRowFocusRequest {
  allowDirectLookup: boolean;
  rowId: string;
  tableId: string;
  target: string;
}

/** Converts a link or accepted selection change into the active focus request. */
export function gridRowFocusRequest(
  change:
    | {
        allowDirectLookup: boolean;
        kind: 'link_target';
        rowId: string | undefined;
        tableId: string;
      }
    | { kind: 'selection_changed' }
): GridRowFocusRequest | undefined {
  if (change.kind === 'selection_changed' || !change.rowId) return undefined;
  return {
    allowDirectLookup: change.allowDirectLookup,
    rowId: change.rowId,
    tableId: change.tableId,
    target: `${change.tableId}:${change.rowId}`,
  };
}

/** Finds a newly available focus target without repeating a consumed request. */
export function findUnconsumedGridRowFocus(
  request: GridRowFocusRequest | undefined,
  consumedTarget: string | undefined,
  rows: GridSnapshot['rows']
): { index: number; target: string } | undefined {
  if (!request || request.target === consumedTarget) return undefined;
  const index = rows.findIndex((row) => row.id === request.rowId);
  return index === -1 ? undefined : { index, target: request.target };
}

/** Adds or replaces a linked row only while its direct focus request is active. */
export function mergeFocusedGridRow(
  rows: GridSnapshot['rows'],
  focusedRow: GridSnapshot['rows'][number],
  request: GridRowFocusRequest | undefined
): GridSnapshot['rows'] {
  return request?.allowDirectLookup && request.rowId === focusedRow.id
    ? upsertGridRow(rows, focusedRow)
    : rows;
}

/** Adds or replaces a row without duplicating an existing page row. */
export function upsertGridRow(
  rows: GridSnapshot['rows'],
  updatedRow: GridSnapshot['rows'][number]
): GridSnapshot['rows'] {
  return rows.some((row) => row.id === updatedRow.id)
    ? rows.map((row) => (row.id === updatedRow.id ? updatedRow : row))
    : [...rows, updatedRow];
}
