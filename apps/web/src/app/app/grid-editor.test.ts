import type { GridSnapshot } from '@byok-grid/db';
import { describe, expect, it } from 'vitest';
import { mergeFocusedGridRow } from './grid-focused-row';

function row(id: string, version: number): GridSnapshot['rows'][number] {
  return { cells: {}, id, position: id, version };
}

describe('focused grid rows', () => {
  it('adds an unloaded linked row once and replaces a loaded row', () => {
    const first = row('00000000-0000-4000-8000-000000000001', 1);
    const focused = row('00000000-0000-4000-8000-000000000002', 1);
    expect(mergeFocusedGridRow([first], focused)).toEqual([first, focused]);
    expect(
      mergeFocusedGridRow([first, focused], { ...focused, version: 2 })
    ).toEqual([first, { ...focused, version: 2 }]);
  });
});
