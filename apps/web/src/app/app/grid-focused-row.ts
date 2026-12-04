import type { GridSnapshot } from '@byok-grid/db';

/** Adds or replaces a linked row without duplicating an existing page row. */
export function mergeFocusedGridRow(
  rows: GridSnapshot['rows'],
  focusedRow: GridSnapshot['rows'][number]
): GridSnapshot['rows'] {
  return rows.some((row) => row.id === focusedRow.id)
    ? rows.map((row) => (row.id === focusedRow.id ? focusedRow : row))
    : [...rows, focusedRow];
}
