import type { GridSnapshot } from '@byok-grid/db';
import { describe, expect, it } from 'vitest';
import {
  findUnconsumedGridRowFocus,
  gridRowFocusRequest,
  mergeFocusedGridRow,
} from './grid-focused-row';

function row(id: string, version: number): GridSnapshot['rows'][number] {
  return { cells: {}, id, position: id, version };
}

describe('focused grid rows', () => {
  const tableId = '00000000-0000-4000-8000-000000000010';

  it('preserves an initial direct link but does not merge it into accepted no-match results', () => {
    const focused = row('00000000-0000-4000-8000-000000000002', 1);
    const request = gridRowFocusRequest({
      allowDirectLookup: true,
      kind: 'link_target',
      rowId: focused.id,
      tableId,
    });

    expect(mergeFocusedGridRow([], focused, request)).toEqual([focused]);
    expect(
      mergeFocusedGridRow(
        [],
        focused,
        gridRowFocusRequest({
          allowDirectLookup: false,
          kind: 'link_target',
          rowId: focused.id,
          tableId,
        })
      )
    ).toEqual([]);
    expect(
      mergeFocusedGridRow(
        [],
        focused,
        gridRowFocusRequest({ kind: 'selection_changed' })
      )
    ).toEqual([]);
  });

  it('focuses each table and row target once across row-array replacements', () => {
    const first = row('00000000-0000-4000-8000-000000000001', 1);
    const second = row('00000000-0000-4000-8000-000000000002', 1);
    const firstRequest = gridRowFocusRequest({
      allowDirectLookup: true,
      kind: 'link_target',
      rowId: first.id,
      tableId,
    });
    const initialFocus = findUnconsumedGridRowFocus(firstRequest, undefined, [
      first,
    ]);

    expect(initialFocus).toEqual({
      index: 0,
      target: `${tableId}:${first.id}`,
    });
    expect(
      findUnconsumedGridRowFocus(firstRequest, initialFocus?.target, [
        first,
        second,
      ])
    ).toBeUndefined();

    const secondRequest = gridRowFocusRequest({
      allowDirectLookup: true,
      kind: 'link_target',
      rowId: second.id,
      tableId,
    });
    expect(
      findUnconsumedGridRowFocus(secondRequest, initialFocus?.target, [
        first,
        second,
      ])
    ).toEqual({ index: 1, target: `${tableId}:${second.id}` });

    const otherTableRequest = gridRowFocusRequest({
      allowDirectLookup: true,
      kind: 'link_target',
      rowId: first.id,
      tableId: '00000000-0000-4000-8000-000000000020',
    });
    expect(
      findUnconsumedGridRowFocus(otherTableRequest, initialFocus?.target, [
        first,
      ])
    ).toEqual({
      index: 0,
      target: `00000000-0000-4000-8000-000000000020:${first.id}`,
    });
  });
});
