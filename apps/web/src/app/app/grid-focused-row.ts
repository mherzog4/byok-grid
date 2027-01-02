import type { GridSnapshot } from '@byok-table/db';

/** One direct-link request to focus a row in a specific table. */
export interface GridRowFocusRequest {
  rowId: string;
  tableId: string;
  target: string;
}

export type FocusedGridRowLocation =
  'current_page' | 'outside_current_results' | 'outside_loaded_page';

/** Converts a link or accepted selection change into the active focus request. */
export function gridRowFocusRequest(
  change:
    | {
        kind: 'link_target';
        rowId: string | undefined;
        tableId: string;
      }
    | { kind: 'selection_changed' }
): GridRowFocusRequest | undefined {
  if (change.kind === 'selection_changed' || !change.rowId) return undefined;
  return {
    rowId: change.rowId,
    tableId: change.tableId,
    target: `${change.tableId}:${change.rowId}`,
  };
}

/** Identifies whether the linked row is in the ordered page or only in its detail anchor. */
export function focusedGridRowLocation(
  request: GridRowFocusRequest | undefined,
  snapshot: Pick<GridSnapshot, 'activeView' | 'rows' | 'searchQuery'>
): FocusedGridRowLocation | undefined {
  if (!request) return undefined;
  if (snapshot.rows.some((row) => row.id === request.rowId)) {
    return 'current_page';
  }
  return snapshot.activeView || snapshot.searchQuery
    ? 'outside_current_results'
    : 'outside_loaded_page';
}

/** Finds a newly available page row or separate detail without repeating focus. */
export function findUnconsumedGridRowFocus(
  request: GridRowFocusRequest | undefined,
  consumedTarget: string | undefined,
  rows: GridSnapshot['rows'],
  focusedRow: GridSnapshot['rows'][number] | undefined
):
  | { index: number; kind: 'page'; target: string }
  | { kind: 'detail'; target: string }
  | undefined {
  if (!request || request.target === consumedTarget) return undefined;
  const index = rows.findIndex((row) => row.id === request.rowId);
  if (index !== -1) return { index, kind: 'page', target: request.target };
  return focusedRow?.id === request.rowId
    ? { kind: 'detail', target: request.target }
    : undefined;
}

/** Appends a result page without reordering rows or changing its cursor. */
export function appendGridPage(
  rows: GridSnapshot['rows'],
  nextPage: Pick<GridSnapshot, 'pageInfo' | 'rows'>
): Pick<GridSnapshot, 'pageInfo' | 'rows'> {
  const existingIds = new Set(rows.map((row) => row.id));
  return {
    pageInfo: nextPage.pageInfo,
    rows: [...rows, ...nextPage.rows.filter((row) => !existingIds.has(row.id))],
  };
}

/** Adds or replaces a row without duplicating an existing page row. */
export function upsertGridRow(
  rows: GridSnapshot['rows'],
  updatedRow: GridSnapshot['rows'][number]
): GridSnapshot['rows'] {
  if (!rows.some((row) => row.id === updatedRow.id)) {
    return [...rows, updatedRow];
  }
  return rows.map((row) => (row.id === updatedRow.id ? updatedRow : row));
}
