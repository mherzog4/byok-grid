'use client';

import type {
  GridSnapshot,
  SqliteBulkRunPreview,
  SqliteWebhookDestinationSummary,
  SqliteWritebackDestinationSummary,
} from '@byok-table/db';
import {
  editableInputValueTypeSchema,
  formatEditableCellDraft,
  gridSearchQuerySchema,
  MAXIMUM_EDITABLE_CELL_BYTES,
  parseEditableCellDraft,
  type BulkRunMode,
  type BulkRunSelectionSnapshot,
  type CellValue,
  type EditableInputValueType,
} from '@byok-table/domain';
import type { RedactedRunEvidence } from '@byok-table/security';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useRouter } from 'next/navigation';
import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { CellDetailPanel } from './cell-detail-panel';
import {
  appendGridPage,
  findUnconsumedGridRowFocus,
  focusedGridRowLocation,
  gridRowFocusRequest,
  upsertGridRow,
  type GridRowFocusRequest,
} from './grid-focused-row';

type RunHistoryPage = {
  nextCursor: string | null;
  runs: RedactedRunEvidence[];
};

export function GridEditor({
  focusedRowId,
  initial,
  webhookDestinations,
  writebackDestinations,
}: {
  focusedRowId: string | undefined;
  initial: GridSnapshot;
  webhookDestinations: SqliteWebhookDestinationSummary[];
  writebackDestinations: SqliteWritebackDestinationSummary[];
}) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState(initial);
  const [error, setError] = useState<string>();
  const [addingRow, setAddingRow] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchDraft, setSearchDraft] = useState(initial.searchQuery ?? '');
  const [searching, setSearching] = useState(false);
  const [focusRequest, setFocusRequest] = useState<
    GridRowFocusRequest | undefined
  >(() =>
    gridRowFocusRequest({
      kind: 'link_target',
      rowId: focusedRowId,
      tableId: initial.table.id,
    })
  );
  const [focusedRow, setFocusedRow] = useState<
    GridSnapshot['rows'][number] | undefined
  >(() => initial.rows.find((row) => row.id === focusedRowId));
  const [runningCell, setRunningCell] = useState<string>();
  const [savingCell, setSavingCell] = useState<string>();
  const [historyCell, setHistoryCell] = useState<string>();
  const [loadingMoreHistory, setLoadingMoreHistory] = useState<string>();
  const [runHistories, setRunHistories] = useState<
    Record<string, RunHistoryPage>
  >({});
  const activeWebhookDestinations = webhookDestinations.filter(
    (destination) => destination.status === 'active'
  );
  const [webhookDestinationId, setWebhookDestinationId] = useState(
    activeWebhookDestinations[0]?.id ?? ''
  );
  const activeWritebackDestinations = writebackDestinations.filter(
    (destination) => destination.status === 'active'
  );
  const [writebackDestinationId, setWritebackDestinationId] = useState(
    activeWritebackDestinations[0]?.id ?? ''
  );
  const [deliveringRow, setDeliveringRow] = useState<string>();
  const [deliveryNotice, setDeliveryNotice] = useState<string>();
  const firstConnectorColumn = initial.columns.find(
    (column) => column.kind === 'connector'
  );
  const [bulkColumnId, setBulkColumnId] = useState(
    firstConnectorColumn?.id ?? ''
  );
  const [bulkMode, setBulkMode] = useState<BulkRunMode>('pending');
  const [bulkRowLimit, setBulkRowLimit] = useState(100);
  const [bulkPreview, setBulkPreview] = useState<SqliteBulkRunPreview>();
  const [bulkBatch, setBulkBatch] = useState<BulkRunProgress>();
  const [previewingBulk, setPreviewingBulk] = useState(false);
  const [startingBulk, setStartingBulk] = useState(false);
  const [cancellingBulk, setCancellingBulk] = useState(false);
  const gridScrollRef = useRef<HTMLElement>(null);
  const [detailCell, setDetailCell] = useState<{
    columnId: string;
    rowId: string;
  }>();
  const hiddenColumnsKey = `byok-table:hidden-columns:${initial.table.id}`;
  const legacyHiddenColumnsKey = `byok-grid:hidden-columns:${initial.table.id}`;
  const [hiddenColumnIds, setHiddenColumnIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const stored = JSON.parse(
        window.localStorage.getItem(hiddenColumnsKey) ??
          window.localStorage.getItem(legacyHiddenColumnsKey) ??
          '[]'
      ) as unknown;
      if (
        window.localStorage.getItem(hiddenColumnsKey) === null &&
        window.localStorage.getItem(legacyHiddenColumnsKey) !== null
      ) {
        window.localStorage.setItem(
          hiddenColumnsKey,
          window.localStorage.getItem(legacyHiddenColumnsKey) ?? '[]'
        );
        window.localStorage.removeItem(legacyHiddenColumnsKey);
      }
      setHiddenColumnIds(
        Array.isArray(stored)
          ? stored.filter((id): id is string => typeof id === 'string')
          : []
      );
    } catch {
      setHiddenColumnIds([]);
    }
  }, [hiddenColumnsKey, legacyHiddenColumnsKey]);

  function setHiddenColumns(next: string[]) {
    setHiddenColumnIds(next);
    window.localStorage.setItem(hiddenColumnsKey, JSON.stringify(next));
  }
  const focusedRowRef = useRef<HTMLDivElement>(null);
  const focusedRowDetailRef = useRef<HTMLElement>(null);
  const focusRequestRef = useRef(focusRequest);
  const consumedFocusTargetRef = useRef<string | undefined>(undefined);
  const bulkColumn = snapshot.columns.find(
    (column) => column.id === bulkColumnId
  );
  const bulkReadiness = bulkColumn?.readiness;

  useEffect(() => {
    setSnapshot(initial);
    setSearchDraft(initial.searchQuery ?? '');
    setBulkPreview(undefined);
  }, [initial]);

  useEffect(() => {
    const nextRequest = gridRowFocusRequest({
      kind: 'link_target',
      rowId: focusedRowId,
      tableId: initial.table.id,
    });
    focusRequestRef.current = nextRequest;
    setFocusRequest(nextRequest);
    setFocusedRow(initial.rows.find((row) => row.id === focusedRowId));
  }, [focusedRowId, initial.rows, initial.table.id]);

  const baseUrl = `/api/workspaces/${snapshot.workspaceId}/tables/${snapshot.table.id}`;
  const activeFocusRequest =
    focusRequest?.tableId === snapshot.table.id ? focusRequest : undefined;
  const activeFocusedRowId = activeFocusRequest?.rowId;
  const focusedRowLocation = focusedGridRowLocation(
    activeFocusRequest,
    snapshot
  );

  useEffect(() => {
    if (!activeFocusedRowId || !focusRequest) return;
    const pageRow = snapshot.rows.find((row) => row.id === activeFocusedRowId);
    if (pageRow) {
      setFocusedRow(pageRow);
      return;
    }
    if (focusedRow?.id === activeFocusedRowId) return;
    const controller = new AbortController();
    const target = focusRequest.target;
    void fetch(`${baseUrl}/rows/${activeFocusedRowId}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok)
          throw new Error('The linked row could not be loaded.');
        return (await response.json()) as GridSnapshot['rows'][number];
      })
      .then((row) => {
        if (focusRequestRef.current?.target === target) setFocusedRow(row);
      })
      .catch((cause) => {
        if (
          focusRequestRef.current?.target === target &&
          !(cause instanceof DOMException && cause.name === 'AbortError')
        ) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'The linked row could not be loaded.'
          );
        }
      });
    return () => controller.abort();
  }, [activeFocusedRowId, baseUrl, focusRequest, focusedRow, snapshot.rows]);
  const hasOutboundActions =
    activeWebhookDestinations.length > 0 ||
    activeWritebackDestinations.length > 0;
  const outboundActionWidth = hasOutboundActions ? 170 : 0;
  const visibleColumns = snapshot.columns.filter(
    (column) => !hiddenColumnIds.includes(column.id)
  );
  const hiddenCount = snapshot.columns.length - visibleColumns.length;
  const minimumGridWidth =
    52 + visibleColumns.length * 190 + outboundActionWidth;
  const gridTemplateColumns = `52px repeat(${visibleColumns.length}, minmax(190px, 1fr))${outboundActionWidth ? ' 170px' : ''}`;
  // TanStack Virtual owns mutable scroll measurements; this component does not
  // pass its returned functions into compiler-memoized children.
  // eslint-disable-next-line react-hooks/incompatible-library
  const rowVirtualizer = useVirtualizer({
    count: snapshot.rows.length,
    estimateSize: () => 47,
    getItemKey: (index) => snapshot.rows[index]?.id ?? index,
    getScrollElement: () => gridScrollRef.current,
    overscan: 10,
  });

  useEffect(() => {
    if (!focusRequest) {
      consumedFocusTargetRef.current = undefined;
      return;
    }
    const pendingFocus = findUnconsumedGridRowFocus(
      focusRequest,
      consumedFocusTargetRef.current,
      snapshot.rows,
      focusedRow
    );
    if (!pendingFocus) return;
    if (pendingFocus.kind === 'detail') {
      focusedRowDetailRef.current?.focus();
      consumedFocusTargetRef.current = pendingFocus.target;
      return;
    }
    rowVirtualizer.scrollToIndex(pendingFocus.index, { align: 'center' });
    let frame = 0;
    let remainingFrames = 5;
    const focusWhenMounted = () => {
      if (focusedRowRef.current) {
        focusedRowRef.current.focus();
        consumedFocusTargetRef.current = pendingFocus.target;
        return;
      }
      remainingFrames -= 1;
      if (remainingFrames > 0) {
        frame = requestAnimationFrame(focusWhenMounted);
      }
    };
    frame = requestAnimationFrame(focusWhenMounted);
    return () => cancelAnimationFrame(frame);
  }, [focusRequest, focusedRow, rowVirtualizer, snapshot.rows]);

  async function addRow() {
    setAddingRow(true);
    setError(undefined);
    try {
      const response = await fetch(`${baseUrl}/rows`, { method: 'POST' });
      if (!response.ok) throw new Error('The row could not be added.');
      const row = (await response.json()) as GridSnapshot['rows'][number];
      if (snapshot.activeView || snapshot.searchQuery) router.refresh();
      else
        setSnapshot((current) => ({
          ...current,
          rows: [...current.rows, row],
        }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setAddingRow(false);
    }
  }

  async function saveInputCell(args: {
    columnId: string;
    draft: string;
    expectedVersion: number;
    rowId: string;
    valueType: EditableInputValueType;
  }) {
    const cellKey = `${args.rowId}:${args.columnId}`;
    setSavingCell(cellKey);
    setError(undefined);

    try {
      const value = parseEditableCellDraft(args.valueType, args.draft);
      const response = await fetch(
        `${baseUrl}/rows/${args.rowId}/cells/${args.columnId}`,
        {
          body: JSON.stringify({
            expectedVersion: args.expectedVersion,
            value,
          }),
          headers: { 'content-type': 'application/json' },
          method: 'PUT',
        }
      );

      if (response.status === 409) {
        await refreshRow(args.rowId);
        throw new Error('Another edit won. The latest value has been loaded.');
      }
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        throw new Error(body.error ?? 'The cell could not be saved.');
      }

      if (snapshot.activeView || snapshot.searchQuery) router.refresh();
      else await refreshRow(args.rowId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setSavingCell(undefined);
    }
  }

  async function runCell(rowId: string, columnId: string) {
    const cellKey = `${rowId}:${columnId}`;
    setRunningCell(cellKey);
    setError(undefined);
    try {
      const response = await fetch(
        `${baseUrl}/rows/${rowId}/columns/${columnId}/run`,
        { method: 'POST' }
      );
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        throw new Error(body.error ?? 'The enrichment could not be queued.');
      }
      const queued = (await response.json()) as {
        cellId: string;
        status: 'queued';
      };
      setSnapshot((current) => ({
        ...current,
        rows: current.rows.map((row) => {
          if (row.id !== rowId) return row;
          const existing = row.cells[columnId];
          return {
            ...row,
            cells: {
              ...row.cells,
              [columnId]: {
                id: queued.cellId,
                status: 'queued',
                value: existing?.value ?? { type: 'empty', value: null },
                version: existing?.version ?? 1,
              },
            },
          };
        }),
      }));
      await pollCell(rowId, columnId);
      if (snapshot.activeView || snapshot.searchQuery) router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setRunningCell(undefined);
    }
  }

  async function loadRunHistory(rowId: string, columnId: string) {
    const cellKey = `${rowId}:${columnId}`;
    if (historyCell === cellKey) {
      setHistoryCell(undefined);
      return;
    }
    setHistoryCell(cellKey);
    if (runHistories[cellKey]) return;
    setError(undefined);
    try {
      const response = await fetch(
        `${baseUrl}/rows/${rowId}/columns/${columnId}/runs`,
        { cache: 'no-store' }
      );
      const body = (await response.json()) as Partial<RunHistoryPage> & {
        error?: string;
      };
      if (!response.ok || !body.runs || body.nextCursor === undefined) {
        throw new Error(body.error ?? 'Run history could not be loaded.');
      }
      const page = { nextCursor: body.nextCursor, runs: body.runs };
      setRunHistories((current) => ({ ...current, [cellKey]: page }));
    } catch (cause) {
      setHistoryCell(undefined);
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    }
  }

  async function loadMoreRunHistory(rowId: string, columnId: string) {
    const cellKey = `${rowId}:${columnId}`;
    const history = runHistories[cellKey];
    if (!history?.nextCursor) return;
    setLoadingMoreHistory(cellKey);
    setError(undefined);
    try {
      const query = new URLSearchParams({ cursor: history.nextCursor });
      const response = await fetch(
        `${baseUrl}/rows/${rowId}/columns/${columnId}/runs?${query}`,
        { cache: 'no-store' }
      );
      const body = (await response.json()) as Partial<RunHistoryPage> & {
        error?: string;
      };
      if (!response.ok || !body.runs || body.nextCursor === undefined) {
        throw new Error(body.error ?? 'More run history could not be loaded.');
      }
      const page = { nextCursor: body.nextCursor, runs: body.runs };
      setRunHistories((current) => {
        const currentHistory = current[cellKey];
        if (!currentHistory) return current;
        const runIds = new Set(currentHistory.runs.map((run) => run.runId));
        return {
          ...current,
          [cellKey]: {
            nextCursor: page.nextCursor,
            runs: [
              ...currentHistory.runs,
              ...page.runs.filter((run) => !runIds.has(run.runId)),
            ],
          },
        };
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setLoadingMoreHistory(undefined);
    }
  }

  async function previewBulkRun(rowLimit = bulkRowLimit) {
    if (!bulkColumnId) return;
    setPreviewingBulk(true);
    setBulkPreview(undefined);
    setBulkBatch(undefined);
    setError(undefined);
    try {
      const query = new URLSearchParams({
        mode: bulkMode,
        rowLimit: String(rowLimit),
      });
      if (snapshot.activeView) query.set('view', snapshot.activeView.id);
      if (snapshot.searchQuery) query.set('search', snapshot.searchQuery);
      const response = await fetch(
        `${baseUrl}/columns/${bulkColumnId}/bulk-runs?${query}`
      );
      const body = (await response.json()) as SqliteBulkRunPreview & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(body.error ?? 'The bulk run could not be previewed.');
      }
      setBulkPreview(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setPreviewingBulk(false);
    }
  }

  async function startBulkRun() {
    if (!bulkPreview) return;
    setStartingBulk(true);
    setError(undefined);
    try {
      const response = await fetch(
        `${baseUrl}/columns/${bulkPreview.column.id}/bulk-runs`,
        {
          body: JSON.stringify({
            expectedSelectedRows: bulkPreview.selectedRows,
            expectedSelectionDigest: bulkPreview.selectionDigest,
            mode: bulkPreview.mode,
            rowLimit: bulkPreview.requestedRowLimit,
            searchQuery: bulkPreview.selection.searchQuery,
            viewId:
              bulkPreview.selection.kind === 'saved_view'
                ? bulkPreview.selection.viewId
                : undefined,
          }),
          headers: { 'content-type': 'application/json' },
          method: 'POST',
        }
      );
      const body = (await response.json()) as BulkRunProgress & {
        error?: string;
      };
      if (!response.ok) {
        if (response.status === 409) setBulkPreview(undefined);
        throw new Error(body.error ?? 'The bulk run could not be queued.');
      }
      setBulkBatch(body);
      setBulkPreview(undefined);
      await pollBulkRun(body.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setStartingBulk(false);
    }
  }

  async function pollBulkRun(batchId: string) {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      const response = await fetch(`${baseUrl}/bulk-runs/${batchId}`);
      if (!response.ok) {
        throw new Error('Bulk-run progress could not be refreshed.');
      }
      const latest = (await response.json()) as BulkRunProgress;
      setBulkBatch(latest);
      const terminalRuns = latest.runs
        ? latest.runs.succeeded + latest.runs.failed + latest.runs.cancelled
        : 0;
      if (latest.status === 'failed' || latest.status === 'cancelled') return;
      if (
        latest.status === 'completed' &&
        latest.items &&
        terminalRuns === latest.items.queued
      ) {
        await refreshFirstPage();
        return;
      }
    }
    throw new Error(
      'The bulk run is still processing. Its progress remains visible below.'
    );
  }

  async function cancelBulkRun() {
    if (
      !bulkBatch ||
      !['queued', 'running'].includes(bulkBatch.status) ||
      !window.confirm(
        'Cancel all remaining work in this bulk run? Provider requests already in flight may still complete and be billed, but their results will be discarded.'
      )
    ) {
      return;
    }
    setCancellingBulk(true);
    setError(undefined);
    try {
      const response = await fetch(`${baseUrl}/bulk-runs/${bulkBatch.id}`, {
        method: 'DELETE',
      });
      const body = (await response.json()) as BulkRunProgress & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(body.error ?? 'The bulk run could not be cancelled.');
      }
      setBulkBatch(body);
      await refreshFirstPage();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setCancellingBulk(false);
    }
  }

  async function refreshFirstPage() {
    const query = new URLSearchParams({ limit: '100' });
    if (snapshot.activeView) query.set('view', snapshot.activeView.id);
    if (snapshot.searchQuery) query.set('search', snapshot.searchQuery);
    const response = await fetch(`${baseUrl}?${query}`);
    if (!response.ok) throw new Error('The grid could not be refreshed.');
    setSnapshot((await response.json()) as GridSnapshot);
  }

  async function pollCell(rowId: string, columnId: string) {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      const latest = await refreshRow(rowId);
      const status = latest.cells[columnId]?.status;
      if (
        status === 'succeeded' ||
        status === 'failed' ||
        status === 'cancelled'
      ) {
        return;
      }
    }
    throw new Error('The run is still queued. Refresh to check its status.');
  }

  async function refreshRow(
    rowId: string
  ): Promise<GridSnapshot['rows'][number]> {
    const response = await fetch(`${baseUrl}/rows/${rowId}`);
    if (!response.ok) throw new Error('The row could not be refreshed.');
    const latest = (await response.json()) as GridSnapshot['rows'][number];
    setSnapshot((current) => ({
      ...current,
      rows: upsertGridRow(current.rows, latest),
    }));
    return latest;
  }

  async function loadMoreRows() {
    if (!snapshot.pageInfo.nextCursor) return;
    setLoadingMore(true);
    setError(undefined);
    try {
      const query = new URLSearchParams({
        cursor: snapshot.pageInfo.nextCursor,
        limit: '100',
      });
      if (snapshot.activeView) query.set('view', snapshot.activeView.id);
      if (snapshot.searchQuery) query.set('search', snapshot.searchQuery);
      const response = await fetch(`${baseUrl}?${query.toString()}`);
      if (!response.ok) throw new Error('More rows could not be loaded.');
      const nextPage = (await response.json()) as GridSnapshot;
      setSnapshot((current) => ({
        ...current,
        columns: nextPage.columns,
        ...appendGridPage(current.rows, nextPage),
      }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setLoadingMore(false);
    }
  }

  async function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedDraft = searchDraft.trim();
    if (!trimmedDraft) {
      await loadSearch(null);
      return;
    }

    const parsed = gridSearchQuerySchema.safeParse(trimmedDraft);
    if (!parsed.success) {
      setError('Search must contain 3 to 120 normalized characters.');
      return;
    }
    await loadSearch(parsed.data);
  }

  async function loadSearch(searchQuery: string | null) {
    setSearching(true);
    setError(undefined);
    setBulkPreview(undefined);
    try {
      const query = new URLSearchParams({ limit: '100' });
      if (snapshot.activeView) query.set('view', snapshot.activeView.id);
      if (searchQuery) query.set('search', searchQuery);
      const response = await fetch(`${baseUrl}?${query}`);
      const body = (await response.json()) as GridSnapshot & { error?: string };
      if (!response.ok) {
        throw new Error(body.error ?? 'The table could not be searched.');
      }

      const nextFocusRequest = gridRowFocusRequest({
        kind: 'selection_changed',
      });
      focusRequestRef.current = nextFocusRequest;
      consumedFocusTargetRef.current = undefined;
      setFocusRequest(nextFocusRequest);
      setFocusedRow(undefined);
      setSnapshot(body);
      setSearchDraft(body.searchQuery ?? '');
      const pageUrl = new URL(window.location.href);
      if (body.searchQuery)
        pageUrl.searchParams.set('search', body.searchQuery);
      else pageUrl.searchParams.delete('search');
      pageUrl.searchParams.delete('row');
      window.history.replaceState(null, '', pageUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setSearching(false);
    }
  }

  function clearFocusedRow() {
    focusRequestRef.current = undefined;
    consumedFocusTargetRef.current = undefined;
    setFocusRequest(undefined);
    setFocusedRow(undefined);
    const pageUrl = new URL(window.location.href);
    pageUrl.searchParams.delete('row');
    window.history.replaceState(null, '', pageUrl);
  }

  function focusCurrentPageRow() {
    if (!activeFocusedRowId) return;
    const index = snapshot.rows.findIndex(
      (row) => row.id === activeFocusedRowId
    );
    if (index === -1) return;
    rowVirtualizer.scrollToIndex(index, { align: 'center' });
    requestAnimationFrame(() => focusedRowRef.current?.focus());
  }

  function focusedRowAllRowsHref(): string | undefined {
    if (!activeFocusedRowId) return undefined;
    const query = new URLSearchParams({
      row: activeFocusedRowId,
      table: snapshot.table.id,
      workspace: snapshot.workspaceId,
    });
    return `/app?${query}`;
  }

  function exportUrl(): string {
    const query = new URLSearchParams();
    if (snapshot.activeView) query.set('view', snapshot.activeView.id);
    if (snapshot.searchQuery) query.set('search', snapshot.searchQuery);
    const suffix = query.size > 0 ? `?${query}` : '';
    return `${baseUrl}/exports/csv${suffix}`;
  }

  async function deliverRow(rowId: string) {
    if (!webhookDestinationId) return;
    setDeliveringRow(rowId);
    setDeliveryNotice(undefined);
    setError(undefined);
    try {
      const response = await fetch(
        `${baseUrl}/webhooks/${webhookDestinationId}/deliveries`,
        {
          body: JSON.stringify({
            deliveryId: crypto.randomUUID(),
            rowId,
          }),
          headers: { 'content-type': 'application/json' },
          method: 'POST',
        }
      );
      const body = (await response.json()) as { error?: string; id?: string };
      if (!response.ok) {
        throw new Error(body.error ?? 'The row could not be delivered.');
      }
      setDeliveryNotice(
        `Row queued for delivery ${body.id?.slice(0, 8) ?? ''}.`
      );
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setDeliveringRow(undefined);
    }
  }

  async function writebackRow(rowId: string) {
    if (!writebackDestinationId) return;
    setDeliveringRow(rowId);
    setDeliveryNotice(undefined);
    setError(undefined);
    try {
      // Dry run first: show the exact diff, and send nothing when the CRM is current.
      const previewResponse = await fetch(
        `${baseUrl}/writebacks/${writebackDestinationId}/preview?rowId=${encodeURIComponent(rowId)}`
      );
      const preview = (await previewResponse.json()) as {
        changes?: Array<{
          after: string;
          before: string | null;
          property: string;
        }>;
        error?: string;
        recordId?: string;
        unchanged?: boolean;
      };
      if (!previewResponse.ok) {
        throw new Error(preview.error ?? 'The writeback dry run failed.');
      }
      if (preview.unchanged) {
        setDeliveryNotice(
          'No change since the last HubSpot update. Nothing was sent.'
        );
        return;
      }
      const diff = (preview.changes ?? [])
        .map(
          ({ after, before, property }) =>
            `${property}: ${before ?? '(not sent before)'} → ${after}`
        )
        .join('\n');
      if (
        !window.confirm(
          `Update HubSpot contact ${preview.recordId}?\n\n${diff}`
        )
      ) {
        return;
      }
      const response = await fetch(
        `${baseUrl}/writebacks/${writebackDestinationId}/deliveries`,
        {
          body: JSON.stringify({
            deliveryId: crypto.randomUUID(),
            rowId,
          }),
          headers: { 'content-type': 'application/json' },
          method: 'POST',
        }
      );
      const body = (await response.json()) as { error?: string; id?: string };
      if (!response.ok) {
        throw new Error(
          body.error ?? 'The contact update could not be queued.'
        );
      }
      setDeliveryNotice(`HubSpot update queued ${body.id?.slice(0, 8) ?? ''}.`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setDeliveringRow(undefined);
    }
  }

  function focusGridSlot(rowIndex: number, columnIndex: number) {
    const find = () =>
      gridScrollRef.current?.querySelector<HTMLElement>(
        `[data-grid-row="${rowIndex}"][data-grid-col="${columnIndex}"]`
      );
    const focus = (slot: HTMLElement) =>
      slot
        .querySelector<HTMLElement>(
          'input, select, textarea, button, [tabindex]'
        )
        ?.focus();
    const slot = find();
    if (slot) return focus(slot);
    // The target row is outside the virtual window: scroll, then focus.
    rowVirtualizer.scrollToIndex(rowIndex);
    requestAnimationFrame(() => {
      const scrolled = find();
      if (scrolled) focus(scrolled);
    });
  }

  /** Spreadsheet-style arrow navigation. Left/Right keep caret moves inside text. */
  function onGridKeyDown(event: KeyboardEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    const slot = target.closest<HTMLElement>('[data-grid-row]');
    if (!slot || event.altKey || event.metaKey || event.ctrlKey) return;
    const caret =
      target instanceof HTMLInputElement && target.selectionStart !== null
        ? {
            atEnd: target.selectionEnd === target.value.length,
            atStart: target.selectionStart === 0 && target.selectionEnd === 0,
          }
        : { atEnd: true, atStart: true };
    let rowDelta = 0;
    let columnDelta = 0;
    if (event.key === 'ArrowUp') rowDelta = -1;
    else if (event.key === 'ArrowDown') rowDelta = 1;
    else if (event.key === 'ArrowLeft' && caret.atStart) columnDelta = -1;
    else if (event.key === 'ArrowRight' && caret.atEnd) columnDelta = 1;
    else if (event.key === 'Enter' && target instanceof HTMLInputElement)
      rowDelta = 1;
    else return;
    if (target instanceof HTMLSelectElement && rowDelta !== 0) return;
    const rowIndex = Number(slot.dataset.gridRow) + rowDelta;
    const columnIndex = Number(slot.dataset.gridCol) + columnDelta;
    if (
      rowIndex < 0 ||
      columnIndex < 0 ||
      rowIndex >= snapshot.rows.length ||
      columnIndex >= visibleColumns.length
    ) {
      return;
    }
    event.preventDefault();
    focusGridSlot(rowIndex, columnIndex);
  }

  return (
    <>
      <section className="grid-toolbar">
        <div className="grid-heading">
          <p className="eyebrow">TABLE</p>
          <h2>{snapshot.table.name}</h2>
          <form
            className="grid-search"
            method="post"
            onSubmit={applySearch}
            role="search"
          >
            <label htmlFor="table-search">Search every column</label>
            <div>
              <input
                id="table-search"
                maxLength={120}
                onChange={(event) => {
                  setSearchDraft(event.currentTarget.value);
                  setBulkPreview(undefined);
                }}
                placeholder="Company, domain, city…"
                type="search"
                value={searchDraft}
              />
              <button disabled={searching} type="submit">
                {searching ? 'Searching…' : 'Search'}
              </button>
              {snapshot.searchQuery ? (
                <button
                  disabled={searching}
                  onClick={() => {
                    setSearchDraft('');
                    void loadSearch(null);
                  }}
                  type="button"
                >
                  Clear
                </button>
              ) : null}
            </div>
            <small>
              Literal, case-insensitive search · 3 character minimum
            </small>
          </form>
        </div>
        <div className="toolbar-actions">
          <a className="button-link" href={exportUrl()}>
            Export CSV
          </a>
          {snapshot.columns.some((column) => column.kind === 'connector') ? (
            <div className="bulk-run-controls">
              <label>
                <span>Enrichment column</span>
                <select
                  onChange={(event) => {
                    setBulkColumnId(event.currentTarget.value);
                    setBulkPreview(undefined);
                  }}
                  value={bulkColumnId}
                >
                  {snapshot.columns
                    .filter((column) => column.kind === 'connector')
                    .map((column) => (
                      <option key={column.id} value={column.id}>
                        {column.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                <span>Rows</span>
                <input
                  max={10_000}
                  min={1}
                  onChange={(event) => {
                    setBulkRowLimit(Number(event.currentTarget.value));
                    setBulkPreview(undefined);
                  }}
                  type="number"
                  value={bulkRowLimit}
                />
              </label>
              <label>
                <span>Mode</span>
                <select
                  onChange={(event) => {
                    setBulkMode(event.currentTarget.value as BulkRunMode);
                    setBulkPreview(undefined);
                  }}
                  value={bulkMode}
                >
                  <option value="pending">Pending only</option>
                  <option value="all">Rerun completed</option>
                </select>
              </label>
              {bulkReadiness && !bulkReadiness.ready ? (
                <span
                  className="field-hint"
                  data-status="warning"
                  role="status"
                >
                  Run blocked: {readinessReasonsLabel(bulkReadiness.reasons)}.
                </span>
              ) : null}
              <button
                disabled={
                  previewingBulk ||
                  startingBulk ||
                  (bulkReadiness !== undefined && !bulkReadiness.ready)
                }
                onClick={() => void previewBulkRun()}
                type="button"
              >
                {previewingBulk ? 'Checking…' : 'Preview run'}
              </button>
              <button
                disabled={previewingBulk || startingBulk}
                onClick={() => {
                  setBulkRowLimit(5);
                  void previewBulkRun(5);
                }}
                title="Preview a 5-row test run before you spend on the full table"
                type="button"
              >
                Try 5 rows
              </button>
            </div>
          ) : null}
          {activeWebhookDestinations.length > 0 ? (
            <label className="webhook-toolbar-control">
              <span>Row destination</span>
              <select
                onChange={(event) =>
                  setWebhookDestinationId(event.currentTarget.value)
                }
                value={webhookDestinationId}
              >
                {activeWebhookDestinations.map((destination) => (
                  <option key={destination.id} value={destination.id}>
                    {destination.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {activeWritebackDestinations.length > 0 ? (
            <label className="webhook-toolbar-control">
              <span>HubSpot writeback</span>
              <select
                onChange={(event) =>
                  setWritebackDestinationId(event.currentTarget.value)
                }
                value={writebackDestinationId}
              >
                {activeWritebackDestinations.map((destination) => (
                  <option key={destination.id} value={destination.id}>
                    {destination.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <button
            className="primary-action"
            disabled={addingRow}
            onClick={addRow}
            type="button"
          >
            {addingRow ? 'Adding…' : 'Add row'}
          </button>
        </div>
      </section>

      {error ? (
        <p className="grid-error" role="alert">
          {error}
        </p>
      ) : null}
      {deliveryNotice ? (
        <p className="grid-notice" role="status">
          {deliveryNotice}
        </p>
      ) : null}

      {activeFocusedRowId ? (
        <section
          aria-label={`Focused row ${activeFocusedRowId}`}
          className="focused-row-detail"
          ref={focusedRowDetailRef}
          tabIndex={-1}
        >
          <div>
            <p className="eyebrow">FOCUSED ROW</p>
            <strong>{activeFocusedRowId}</strong>
            <p role="status">
              {focusedRowLocation === 'current_page'
                ? 'This row is in the current results.'
                : focusedRowLocation === 'outside_current_results'
                  ? 'This row is outside the current search or saved-view results.'
                  : 'This row is outside the current loaded page. The ordered page remains unchanged.'}
            </p>
          </div>
          {focusedRow?.id === activeFocusedRowId ? (
            <dl>
              {snapshot.columns.map((column) => (
                <div key={column.id}>
                  <dt>{column.name}</dt>
                  <dd>
                    {formatCellValue(focusedRow.cells[column.id]?.value) ||
                      'Empty'}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p>Loading linked row…</p>
          )}
          <div className="focused-row-actions">
            {focusedRowLocation === 'current_page' ? (
              <button onClick={focusCurrentPageRow} type="button">
                Go to row in results
              </button>
            ) : null}
            {focusedRowLocation === 'outside_current_results' ? (
              <a href={focusedRowAllRowsHref()}>Show row in all rows</a>
            ) : null}
            <button onClick={clearFocusedRow} type="button">
              Clear row focus
            </button>
          </div>
        </section>
      ) : null}

      {bulkPreview ? (
        <section className="bulk-run-panel" aria-label="Bulk run confirmation">
          <div>
            <p className="eyebrow">CONFIRM BULK RUN</p>
            <h3>{bulkPreview.column.name}</h3>
            <p>
              {bulkPreview.selectedRows.toLocaleString()} rows · up to{' '}
              {bulkPreview.estimatedProviderRequests.toLocaleString()} provider
              requests including retries
              {bulkPreview.estimatedMaxOutputTokens === null
                ? ''
                : ` · ${bulkPreview.estimatedMaxOutputTokens.toLocaleString()} maximum output tokens`}
            </p>
            {bulkPreview.selection.kind === 'saved_view' ? (
              <small>
                Saved view “{bulkPreview.selection.name}” contains{' '}
                {bulkPreview.scopedRows.toLocaleString()} of{' '}
                {bulkPreview.totalRows.toLocaleString()} table rows. The exact
                ordered selection will be frozen at confirmation.
              </small>
            ) : (
              <small>
                All {bulkPreview.totalRows.toLocaleString()} table rows are in
                scope. The exact ordered selection will be frozen at
                confirmation.
              </small>
            )}
            {bulkPreview.selection.searchQuery ? (
              <small>
                Search “{bulkPreview.selection.searchQuery}” is frozen into this
                selection.
              </small>
            ) : null}
            <small>
              {(
                bulkPreview.scopedRows - bulkPreview.inputReadyRows
              ).toLocaleString()}{' '}
              in-scope rows lack required inputs;{' '}
              {bulkPreview.excludedByModeRows.toLocaleString()} are excluded by
              the selected mode.
            </small>
            {bulkPreview.limitViolations.map((violation) => (
              <p className="form-error" key={violation}>
                {violation}
              </p>
            ))}
          </div>
          <div className="bulk-run-actions">
            <button onClick={() => setBulkPreview(undefined)} type="button">
              Cancel
            </button>
            <button
              className="primary-action"
              disabled={
                startingBulk ||
                bulkPreview.selectedRows === 0 ||
                bulkPreview.limitViolations.length > 0
              }
              onClick={() => void startBulkRun()}
              type="button"
            >
              {startingBulk ? 'Starting…' : 'Confirm and run'}
            </button>
          </div>
        </section>
      ) : null}

      {bulkBatch ? (
        <section className="bulk-run-progress" aria-live="polite">
          <strong>Bulk run: {bulkBatch.status}</strong>
          <span>
            {bulkBatch.selection.kind === 'saved_view'
              ? `Frozen from “${bulkBatch.selection.name}”`
              : 'Frozen from all rows'}
          </span>
          <span>
            {bulkBatch.items
              ? `${bulkBatch.items.queued} queued, ${bulkBatch.items.skipped} skipped, ${bulkBatch.items.pending} pending expansion`
              : `${bulkBatch.selectedRowCount} rows selected`}
          </span>
          {bulkBatch.runs ? (
            <span>
              {bulkBatch.runs.succeeded} succeeded, {bulkBatch.runs.running}{' '}
              running, {bulkBatch.runs.queued} waiting, {bulkBatch.runs.failed}{' '}
              failed
            </span>
          ) : null}
          {bulkBatch.usage && bulkBatch.usage.totalTokens > 0 ? (
            <span>
              {bulkBatch.usage.inputTokens.toLocaleString()} input tokens,{' '}
              {bulkBatch.usage.outputTokens.toLocaleString()} output tokens
            </span>
          ) : null}
          {bulkBatch.status === 'queued' || bulkBatch.status === 'running' ? (
            <button
              className="danger-button"
              disabled={cancellingBulk}
              onClick={() => void cancelBulkRun()}
              type="button"
            >
              {cancellingBulk ? 'Cancelling…' : 'Cancel remaining work'}
            </button>
          ) : null}
        </section>
      ) : null}

      {hiddenCount > 0 ? (
        <div className="grid-notice">
          {hiddenCount} hidden column{hiddenCount === 1 ? '' : 's'}.{' '}
          <button onClick={() => setHiddenColumns([])} type="button">
            Show all columns
          </button>
        </div>
      ) : null}
      <section
        className="editable-grid"
        aria-label={snapshot.table.name}
        onKeyDown={onGridKeyDown}
        ref={gridScrollRef}
      >
        <div
          className="editable-grid-row editable-grid-header"
          style={{
            gridTemplateColumns,
            minWidth: minimumGridWidth,
          }}
        >
          <span>#</span>
          {visibleColumns.map((column) => (
            <span className="grid-column-heading" key={column.id}>
              <button
                aria-label={`Hide column ${column.name}`}
                className="column-hide-button"
                onClick={() =>
                  setHiddenColumns([...hiddenColumnIds, column.id])
                }
                title="Hide column"
                type="button"
              >
                ×
              </button>
              <a
                aria-label={`Edit column ${column.name}`}
                className="column-hide-button"
                href={`/app?workspace=${encodeURIComponent(snapshot.workspaceId)}&table=${encodeURIComponent(snapshot.table.id)}&panel=columns&edit=${encodeURIComponent(column.id)}#column-settings`}
                title="Edit column"
              >
                ✎
              </a>
              {column.name}
              {column.kind === 'input' ? (
                <small>{formatColumnType(column.valueType)}</small>
              ) : null}
              {column.runMode === 'on_change' ? <small>Auto</small> : null}
              {column.readiness && !column.readiness.ready ? (
                <small
                  data-status="warning"
                  id={`column-readiness-${column.id}`}
                  role="status"
                >
                  Run blocked: {readinessReasonsLabel(column.readiness.reasons)}
                </small>
              ) : null}
            </span>
          ))}
          {hasOutboundActions ? <span>Outbound</span> : null}
        </div>

        {snapshot.rows.length === 0 ? (
          <div className="empty-state">
            <strong>
              {snapshot.searchQuery
                ? `No rows contain “${snapshot.searchQuery}”.`
                : snapshot.activeView
                  ? `No rows match “${snapshot.activeView.name}”.`
                  : 'Your first table is ready.'}
            </strong>
            <p>
              {snapshot.searchQuery
                ? 'Try a broader term or clear the table search.'
                : snapshot.activeView
                  ? 'Edit the saved view or switch to All rows.'
                  : 'Add a row, then fill the typed input columns.'}
            </p>
          </div>
        ) : (
          <div
            className="virtual-grid-body"
            style={{
              height: rowVirtualizer.getTotalSize(),
              minWidth: minimumGridWidth,
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const row = snapshot.rows[virtualRow.index]!;
              const rowIndex = virtualRow.index;
              const renderCell = (
                column: GridSnapshot['columns'][number],
                cell: GridSnapshot['rows'][number]['cells'][string] | undefined
              ) => {
                if (column.kind === 'connector') {
                  const connectorValue = formatCellValue(cell?.value);
                  const cellKey = `${row.id}:${column.id}`;
                  return (
                    <div className="connector-cell" key={column.id}>
                      <span data-status={cell?.status ?? 'idle'}>
                        {cell?.status ?? 'idle'}
                      </span>
                      {connectorValue ? (
                        <code title={connectorValue}>{connectorValue}</code>
                      ) : null}
                      <button
                        aria-describedby={
                          column.readiness && !column.readiness.ready
                            ? `column-readiness-${column.id}`
                            : undefined
                        }
                        disabled={
                          runningCell === cellKey ||
                          cell?.status === 'queued' ||
                          cell?.status === 'running' ||
                          (column.readiness !== undefined &&
                            !column.readiness.ready)
                        }
                        onClick={() => void runCell(row.id, column.id)}
                        type="button"
                      >
                        {runningCell === cellKey ? 'Waiting…' : 'Run'}
                      </button>
                      <button
                        onClick={() => void loadRunHistory(row.id, column.id)}
                        type="button"
                      >
                        {historyCell === cellKey ? 'Hide history' : 'History'}
                      </button>
                      {historyCell === cellKey ? (
                        <div
                          aria-busy={loadingMoreHistory === cellKey}
                          className="connector-run-history"
                        >
                          {(runHistories[cellKey]?.runs ?? []).length === 0 ? (
                            <span>No recorded runs.</span>
                          ) : (
                            runHistories[cellKey]?.runs.map((run) => (
                              <article key={run.runId}>
                                <strong>{runOutcomeLabel(run)}</strong>
                                <span>
                                  {run.connectorId}@{run.connectorVersion} ·
                                  attempt {run.attempt}
                                </span>
                                {run.errorCode ? (
                                  <code>{run.errorCode}</code>
                                ) : null}
                                {run.limitations.length > 0 ? (
                                  <span>{run.limitations.join(', ')}</span>
                                ) : null}
                                <a
                                  href={`${baseUrl}/rows/${row.id}/columns/${column.id}/runs/${run.runId}/evidence`}
                                >
                                  Download evidence
                                </a>
                              </article>
                            ))
                          )}
                          {runHistories[cellKey]?.nextCursor ? (
                            <button
                              disabled={loadingMoreHistory === cellKey}
                              onClick={() =>
                                void loadMoreRunHistory(row.id, column.id)
                              }
                              type="button"
                            >
                              {loadingMoreHistory === cellKey
                                ? 'Loading more…'
                                : 'Load more'}
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                      <button
                        aria-label={`Details for ${column.name}`}
                        onClick={() =>
                          setDetailCell({ columnId: column.id, rowId: row.id })
                        }
                        title="Runs, provenance, and revert"
                        type="button"
                      >
                        Details
                      </button>
                    </div>
                  );
                }
                if (column.kind === 'formula') {
                  return (
                    <div className="formula-cell" key={column.id} tabIndex={-1}>
                      <span aria-hidden="true">ƒ</span>
                      <output>{formatCellValue(cell?.value)}</output>
                    </div>
                  );
                }
                const cellKey = `${row.id}:${column.id}`;
                if (column.kind !== 'input') {
                  return (
                    <div className="formula-cell" key={column.id} tabIndex={-1}>
                      <output>{formatCellValue(cell?.value)}</output>
                    </div>
                  );
                }
                const inputValueType = editableInputValueTypeSchema.safeParse(
                  column.valueType
                );
                if (!inputValueType.success) {
                  return (
                    <div className="formula-cell" key={column.id} tabIndex={-1}>
                      <output>Unsupported input type</output>
                    </div>
                  );
                }
                return (
                  <InputCellEditor
                    cell={cell}
                    column={{
                      ...column,
                      kind: 'input',
                      valueType: inputValueType.data,
                    }}
                    disabled={savingCell === cellKey}
                    key={column.id}
                    onCommit={(draft) =>
                      saveInputCell({
                        columnId: column.id,
                        draft,
                        expectedVersion: cell?.version ?? 0,
                        rowId: row.id,
                        valueType: inputValueType.data,
                      })
                    }
                  />
                );
              };
              return (
                <div
                  aria-label={
                    row.id === activeFocusedRowId
                      ? `Focused row ${rowIndex + 1} in ${snapshot.table.name}`
                      : undefined
                  }
                  className={`editable-grid-row virtual-grid-row${
                    row.id === activeFocusedRowId ? ' focused-row' : ''
                  }`}
                  data-index={virtualRow.index}
                  key={virtualRow.key}
                  ref={(element) => {
                    rowVirtualizer.measureElement(element);
                    if (row.id === activeFocusedRowId) {
                      focusedRowRef.current = element;
                    }
                  }}
                  style={{
                    gridTemplateColumns,
                    minWidth: minimumGridWidth,
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  tabIndex={row.id === activeFocusedRowId ? -1 : undefined}
                >
                  <span className="row-number">{rowIndex + 1}</span>
                  {visibleColumns.map((column, columnIndex) => {
                    const cell = row.cells[column.id];
                    return (
                      <div
                        className="grid-cell-slot"
                        data-grid-col={columnIndex}
                        data-grid-row={rowIndex}
                        key={column.id}
                      >
                        {renderCell(column, cell)}
                      </div>
                    );
                  })}
                  {hasOutboundActions ? (
                    <div className="webhook-row-action">
                      {activeWebhookDestinations.length > 0 ? (
                        <button
                          disabled={deliveringRow === row.id}
                          onClick={() => void deliverRow(row.id)}
                          type="button"
                        >
                          {deliveringRow === row.id ? 'Queueing…' : 'Webhook'}
                        </button>
                      ) : null}
                      {activeWritebackDestinations.length > 0 ? (
                        <button
                          disabled={deliveringRow === row.id}
                          onClick={() => void writebackRow(row.id)}
                          type="button"
                        >
                          {deliveringRow === row.id ? 'Queueing…' : 'HubSpot'}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
      {snapshot.pageInfo.hasMore ? (
        <div className="grid-pagination">
          <span>{snapshot.rows.length.toLocaleString()} rows loaded</span>
          <button disabled={loadingMore} onClick={loadMoreRows} type="button">
            {loadingMore ? 'Loading…' : 'Load 100 more'}
          </button>
        </div>
      ) : null}
      {detailCell ? (
        <CellDetailPanel
          baseUrl={baseUrl}
          columnId={detailCell.columnId}
          key={`${detailCell.rowId}:${detailCell.columnId}`}
          onChanged={() => void refreshRow(detailCell.rowId)}
          onClose={() => setDetailCell(undefined)}
          rowId={detailCell.rowId}
        />
      ) : null}
    </>
  );
}

function InputCellEditor({
  cell,
  column,
  disabled,
  onCommit,
}: {
  cell: GridSnapshot['rows'][number]['cells'][string] | undefined;
  column: GridSnapshot['columns'][number] & {
    kind: 'input';
    valueType: EditableInputValueType;
  };
  disabled: boolean;
  onCommit: (draft: string) => Promise<void>;
}) {
  const canonicalDraft =
    column.valueType === 'timestamp' && cell?.value.type === 'timestamp'
      ? toLocalDateTimeDraft(cell.value.value)
      : formatEditableCellDraft(cell?.value);
  const editorKey = `${cell?.id ?? column.id}:${cell?.version ?? 0}`;
  const commitIfChanged = (draft: string) => {
    if (draft !== canonicalDraft) void onCommit(draft);
  };

  return (
    <label className="grid-cell typed-grid-cell">
      <span className="sr-only">{column.name}</span>
      {column.valueType === 'boolean' ? (
        <select
          aria-label={column.name}
          defaultValue={canonicalDraft}
          disabled={disabled}
          key={editorKey}
          onChange={(event) => commitIfChanged(event.currentTarget.value)}
        >
          <option value="">Empty</option>
          <option value="true">True</option>
          <option value="false">False</option>
        </select>
      ) : (
        <input
          aria-label={column.name}
          defaultValue={canonicalDraft}
          disabled={disabled}
          inputMode={column.valueType === 'number' ? 'decimal' : undefined}
          key={editorKey}
          maxLength={
            column.valueType === 'text' || column.valueType === 'json'
              ? MAXIMUM_EDITABLE_CELL_BYTES
              : undefined
          }
          onBlur={(event) => commitIfChanged(event.currentTarget.value)}
          placeholder={
            column.valueType === 'json' ? '{"key":"value"}' : undefined
          }
          spellCheck={column.valueType === 'json' ? false : undefined}
          step={column.valueType === 'number' ? 'any' : undefined}
          type={
            column.valueType === 'number'
              ? 'number'
              : column.valueType === 'timestamp'
                ? 'datetime-local'
                : 'text'
          }
        />
      )}
    </label>
  );
}

function toLocalDateTimeDraft(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function formatColumnType(valueType: CellValue['type']): string {
  switch (valueType) {
    case 'boolean':
      return 'True / false';
    case 'timestamp':
      return 'Date & time';
    case 'json':
      return 'JSON';
    case 'empty':
      return 'Empty';
    case 'number':
      return 'Number';
    case 'text':
      return 'Text';
  }
}

function readinessReasonsLabel(reasons: readonly string[]): string {
  return reasons.map((reason) => reason.replaceAll('_', ' ')).join('; ');
}

function runOutcomeLabel(run: RedactedRunEvidence): string {
  if (run.outcome) return run.outcome.replaceAll('_', ' ');
  return run.status === 'succeeded' ? 'legacy outcome unavailable' : run.status;
}

interface BulkRunProgress {
  cancelledAt: string | null;
  cancelledByUserId: string | null;
  errorMessage: string | null;
  estimatedMaxOutputTokens: number | null;
  estimatedProviderRequests: number;
  id: string;
  items?: { pending: number; queued: number; skipped: number };
  queuedRowCount: number;
  runs?: {
    cancelled: number;
    failed: number;
    queued: number;
    running: number;
    succeeded: number;
  };
  selectedRowCount: number;
  selection: BulkRunSelectionSnapshot;
  selectionDigest: string;
  skippedRowCount: number;
  status: 'cancelled' | 'completed' | 'failed' | 'queued' | 'running';
  usage?: {
    estimatedCostMicros: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
}

function formatCellValue(value: CellValue | undefined): string {
  if (!value || value.type === 'empty') return '';
  if (value.type === 'json') return JSON.stringify(value.value);
  if (value.type === 'boolean') return value.value ? 'TRUE' : 'FALSE';
  return String(value.value);
}
