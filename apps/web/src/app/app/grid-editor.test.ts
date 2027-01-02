import type { GridSnapshot } from '@byok-table/db';
import { describe, expect, it } from 'vitest';
import {
  appendGridPage,
  findUnconsumedGridRowFocus,
  focusedGridRowLocation,
  gridRowFocusRequest,
} from './grid-focused-row';

function row(id: string, version: number): GridSnapshot['rows'][number] {
  return { cells: {}, id, position: id, version };
}

describe('focused grid rows', () => {
  const tableId = '00000000-0000-4000-8000-000000000010';

  it('keeps an off-page focused row outside the ordered result page', () => {
    const first = row('00000000-0000-4000-8000-000000000001', 1);
    const second = row('00000000-0000-4000-8000-000000000002', 1);
    const focused = row('00000000-0000-4000-8000-000000000003', 1);
    const request = gridRowFocusRequest({
      kind: 'link_target',
      rowId: focused.id,
      tableId,
    });

    expect(
      focusedGridRowLocation(request, {
        activeView: null,
        rows: [first],
        searchQuery: null,
      })
    ).toBe('outside_loaded_page');
    const page = appendGridPage([first], {
      pageInfo: { hasMore: true, nextCursor: 'next-page' },
      rows: [second],
    });
    expect(page.rows).toEqual([first, second]);
    expect(page.rows).not.toContain(focused);
  });

  it.each([
    [{ id: 'view-1', name: 'Qualified' }, null],
    [null, 'qualified leads'],
  ])(
    'states that a focused row excluded by the active view or search is outside current results',
    (activeView, searchQuery) => {
      const focused = row('00000000-0000-4000-8000-000000000003', 1);
      const request = gridRowFocusRequest({
        kind: 'link_target',
        rowId: focused.id,
        tableId,
      });

      expect(
        focusedGridRowLocation(request, {
          activeView,
          rows: [],
          searchQuery,
        })
      ).toBe('outside_current_results');
    }
  );

  it('preserves page ordering and cursors when more rows load around a focused detail', () => {
    const first = row('00000000-0000-4000-8000-000000000001', 1);
    const duplicate = { ...first, version: 2 };
    const second = row('00000000-0000-4000-8000-000000000002', 1);
    const third = row('00000000-0000-4000-8000-000000000003', 1);

    expect(
      appendGridPage([first, second], {
        pageInfo: { hasMore: true, nextCursor: 'preserved-cursor' },
        rows: [duplicate, third],
      })
    ).toEqual({
      pageInfo: { hasMore: true, nextCursor: 'preserved-cursor' },
      rows: [first, second, third],
    });
  });

  it('focuses each page row or separate focused-row detail once', () => {
    const first = row('00000000-0000-4000-8000-000000000001', 1);
    const second = row('00000000-0000-4000-8000-000000000002', 1);
    const firstRequest = gridRowFocusRequest({
      kind: 'link_target',
      rowId: first.id,
      tableId,
    });
    const initialFocus = findUnconsumedGridRowFocus(
      firstRequest,
      undefined,
      [first],
      first
    );

    expect(initialFocus).toEqual({
      index: 0,
      kind: 'page',
      target: `${tableId}:${first.id}`,
    });
    expect(
      findUnconsumedGridRowFocus(
        firstRequest,
        initialFocus?.target,
        [first, second],
        first
      )
    ).toBeUndefined();

    const secondRequest = gridRowFocusRequest({
      kind: 'link_target',
      rowId: second.id,
      tableId,
    });
    expect(
      findUnconsumedGridRowFocus(
        secondRequest,
        initialFocus?.target,
        [first],
        second
      )
    ).toEqual({ kind: 'detail', target: `${tableId}:${second.id}` });
    expect(
      findUnconsumedGridRowFocus(
        secondRequest,
        `${tableId}:${second.id}`,
        [first],
        second
      )
    ).toBeUndefined();
  });
});
