/**
 * Thin client for the byok-grid HTTP API. It holds no policy of its own: the
 * server enforces previews, digests, ceilings, budgets, roles, and versions.
 */
export class GridApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

export interface GridApiOptions {
  baseUrl: string;
  fetch?: typeof globalThis.fetch;
}

export function createGridApi({
  baseUrl,
  fetch = globalThis.fetch,
}: GridApiOptions) {
  const origin = new URL(baseUrl).origin;

  async function call<T>(
    method: string,
    path: string,
    body?: unknown
  ): Promise<T> {
    // No cookie and no Origin header: the API's origin guard treats this as a
    // headless client (apps/web/src/lib/request-origin.ts).
    const response = await fetch(`${origin}${path}`, {
      method,
      ...(body === undefined
        ? {}
        : {
            body: JSON.stringify(body),
            headers: { 'content-type': 'application/json' },
          }),
    });
    const text = await response.text();
    const parsed: unknown = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const message =
        (parsed as { error?: string } | null)?.error ??
        `HTTP ${response.status}`;
      throw new GridApiError(message, response.status);
    }
    return parsed as T;
  }

  const ws = (workspaceId: string) =>
    `/api/workspaces/${encodeURIComponent(workspaceId)}`;
  const table = (workspaceId: string, tableId: string) =>
    `${ws(workspaceId)}/tables/${encodeURIComponent(tableId)}`;

  return {
    addRow: (w: string, t: string) => call('POST', `${table(w, t)}/rows`, {}),
    bulkRunStatus: (w: string, t: string, batchId: string) =>
      call('GET', `${table(w, t)}/bulk-runs/${encodeURIComponent(batchId)}`),
    cancelBulkRun: (w: string, t: string, batchId: string) =>
      call('DELETE', `${table(w, t)}/bulk-runs/${encodeURIComponent(batchId)}`),
    cellHistory: (w: string, t: string, rowId: string, columnId: string) =>
      call('GET', `${table(w, t)}/rows/${rowId}/cells/${columnId}/history`),
    evaluateColumns: (
      w: string,
      t: string,
      expectedColumnId: string,
      candidateColumnIds: string[]
    ) =>
      call('POST', `${table(w, t)}/evaluations`, {
        candidateColumnIds,
        expectedColumnId,
      }),
    listTables: (w: string) => call('GET', `${ws(w)}/tables`),
    listWorkspaces: () => call('GET', '/api/workspaces'),
    previewBulkRun: (
      w: string,
      t: string,
      columnId: string,
      selection: BulkSelection
    ) => {
      const query = new URLSearchParams({
        mode: selection.mode,
        rowLimit: String(selection.rowLimit),
      });
      if (selection.viewId) query.set('view', selection.viewId);
      if (selection.searchQuery) query.set('search', selection.searchQuery);
      return call(
        'GET',
        `${table(w, t)}/columns/${columnId}/bulk-runs?${query}`
      );
    },
    readTable: (
      w: string,
      t: string,
      options: {
        cursor?: string | undefined;
        limit?: number | undefined;
        searchQuery?: string | undefined;
        viewId?: string | undefined;
      } = {}
    ) => {
      const query = new URLSearchParams({ limit: String(options.limit ?? 50) });
      if (options.cursor) query.set('cursor', options.cursor);
      if (options.searchQuery) query.set('search', options.searchQuery);
      if (options.viewId) query.set('view', options.viewId);
      return call<TableSnapshot>('GET', `${table(w, t)}?${query}`);
    },
    restoreCell: (
      w: string,
      t: string,
      rowId: string,
      columnId: string,
      runId: string,
      expectedVersion: number
    ) =>
      call('POST', `${table(w, t)}/rows/${rowId}/cells/${columnId}/history`, {
        expectedVersion,
        runId,
      }),
    runCell: (w: string, t: string, rowId: string, columnId: string) =>
      call('POST', `${table(w, t)}/rows/${rowId}/columns/${columnId}/run`, {}),
    spend: (w: string) => call('GET', `${ws(w)}/budgets`),
    startBulkRun: (
      w: string,
      t: string,
      columnId: string,
      selection: BulkSelection & {
        expectedSelectedRows: number;
        expectedSelectionDigest: string;
      }
    ) =>
      call('POST', `${table(w, t)}/columns/${columnId}/bulk-runs`, {
        expectedSelectedRows: selection.expectedSelectedRows,
        expectedSelectionDigest: selection.expectedSelectionDigest,
        mode: selection.mode,
        rowLimit: selection.rowLimit,
        ...(selection.searchQuery
          ? { searchQuery: selection.searchQuery }
          : {}),
        ...(selection.viewId ? { viewId: selection.viewId } : {}),
      }),
    waterfallInsights: (w: string, t: string, columnId: string) =>
      call('GET', `${table(w, t)}/columns/${columnId}/waterfall-insights`),
    writeCell: (
      w: string,
      t: string,
      rowId: string,
      columnId: string,
      value: { type: string; value: unknown },
      expectedVersion: number
    ) =>
      call('PUT', `${table(w, t)}/rows/${rowId}/cells/${columnId}`, {
        expectedVersion,
        value,
      }),
  };
}

export type GridApi = ReturnType<typeof createGridApi>;

export interface BulkSelection {
  mode: 'all' | 'pending';
  rowLimit: number;
  searchQuery?: string | undefined;
  viewId?: string | undefined;
}

export interface TableSnapshot {
  columns: Array<{ id: string; kind: string; name: string; valueType: string }>;
  pageInfo: { hasMore: boolean; nextCursor: string | null };
  rows: Array<{
    cells: Record<
      string,
      {
        status: string;
        value: { type: string; value: unknown };
        version: number;
      }
    >;
    id: string;
  }>;
  table: { id: string; name: string };
}

/** Rows keyed by column name, with the versions an agent needs for writes. */
export function compactSnapshot(snapshot: TableSnapshot) {
  return {
    columns: snapshot.columns.map(({ id, kind, name, valueType }) => ({
      id,
      kind,
      name,
      valueType,
    })),
    nextCursor: snapshot.pageInfo.nextCursor,
    rows: snapshot.rows.map((row) => ({
      cells: Object.fromEntries(
        snapshot.columns.map((column) => {
          const cell = row.cells[column.id];
          return [
            column.name,
            cell
              ? {
                  status: cell.status,
                  value: cell.value.value,
                  version: cell.version,
                }
              : { status: 'empty', value: null, version: 0 },
          ];
        })
      ),
      rowId: row.id,
    })),
    table: snapshot.table,
  };
}

function readCliUrl(suffix: 'URL' | 'PUBLIC_URL'): string | undefined {
  const current = process.env[`BYOK_TABLE_${suffix}`];
  if (current) return current;
  const legacy = process.env[`BYOK_GRID_${suffix}`];
  return legacy || undefined;
}

export function defaultBaseUrl(): string {
  return (
    readCliUrl('URL') ?? readCliUrl('PUBLIC_URL') ?? 'http://127.0.0.1:3000'
  );
}
