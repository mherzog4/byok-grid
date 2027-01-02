'use client';

import type { CellValue } from '@byok-table/domain';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

interface HistoryRun {
  actionId: string;
  artifactSha256: string | null;
  attempt: number;
  connectorId: string;
  connectorVersion: string;
  createdAt: string;
  errorCode: string | null;
  errorMessage: string | null;
  id: string;
  latencyMs: number | null;
  providerUnits: { totalTokens?: number } | null;
  status: string;
  value: CellValue | null;
}

interface CellHistoryResponse {
  cell: { status: string; value: CellValue; version: number } | null;
  column: { id: string; kind: string; name: string; valueType: string };
  error?: string;
  runs: HistoryRun[];
}

/**
 * Side drawer for one enrichment cell: current value, every run with its
 * provenance and token use, a diff against the previous value, revert, and
 * "add JSON field as column".
 */
export function CellDetailPanel({
  baseUrl,
  columnId,
  onChanged,
  onClose,
  rowId,
}: {
  baseUrl: string;
  columnId: string;
  onChanged: () => void;
  onClose: () => void;
  rowId: string;
}) {
  const router = useRouter();
  const [history, setHistory] = useState<CellHistoryResponse>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState<string>();
  const historyUrl = `${baseUrl}/rows/${rowId}/cells/${columnId}/history`;

  // Bump `reloadKey` to fetch the history again after a restore.
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void fetch(historyUrl, { cache: 'no-store' })
      .then(async (response) => ({
        body: (await response.json()) as CellHistoryResponse,
        ok: response.ok,
      }))
      .then(({ body, ok }) => {
        if (cancelled) return;
        if (!ok) setError(body.error ?? 'The history could not be loaded.');
        else {
          setError(undefined);
          setHistory(body);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [historyUrl, reloadKey]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function restore(run: HistoryRun) {
    if (!history?.cell) return;
    setPending(run.id);
    setError(undefined);
    try {
      const response = await fetch(historyUrl, {
        body: JSON.stringify({
          expectedVersion: history.cell.version,
          runId: run.id,
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok)
        throw new Error(body.error ?? 'The value could not be restored.');
      setReloadKey((key) => key + 1);
      onChanged();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'The value could not be restored.'
      );
    } finally {
      setPending(undefined);
    }
  }

  async function addFieldColumn(path: string) {
    if (!history) return;
    setPending(`field:${path}`);
    setError(undefined);
    try {
      const response = await fetch(`${baseUrl}/columns/formula`, {
        body: JSON.stringify({
          expression: {
            args: [
              { columnId, type: 'column' },
              { type: 'literal', value: { type: 'text', value: path } },
            ],
            function: 'get',
            type: 'call',
          },
          name: `${history.column.name} · ${path}`.slice(0, 120),
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok)
        throw new Error(body.error ?? 'The column could not be added.');
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'The column could not be added.'
      );
    } finally {
      setPending(undefined);
    }
  }

  const current = history?.cell?.value;
  const successful = history?.runs.filter((run) => run.value) ?? [];
  const previous = successful.find(
    (run) => run.value && !sameValue(run.value, current)
  );
  const fields = current?.type === 'json' ? leafPaths(current.value) : [];

  return (
    <aside aria-label="Cell details" className="cell-detail-panel">
      <header>
        <div>
          <p className="eyebrow">CELL HISTORY</p>
          <h2>{history?.column.name ?? 'Loading…'}</h2>
        </div>
        <button aria-label="Close cell details" onClick={onClose} type="button">
          ×
        </button>
      </header>
      {error ? (
        <p className="grid-error" role="alert">
          {error}
        </p>
      ) : null}

      <section>
        <h3>Current value</h3>
        <pre>{formatValue(current)}</pre>
        {previous?.value ? (
          <details>
            <summary>Diff since the previous value</summary>
            <div className="cell-diff">
              <div>
                <small>
                  Before · {new Date(previous.createdAt).toLocaleString()}
                </small>
                <pre data-diff="removed">{formatValue(previous.value)}</pre>
              </div>
              <div>
                <small>Now</small>
                <pre data-diff="added">{formatValue(current)}</pre>
              </div>
            </div>
          </details>
        ) : null}
      </section>

      {fields.length > 0 ? (
        <section>
          <h3>Fields</h3>
          <p className="muted">
            Add a field as its own column. It updates when this cell changes.
          </p>
          <ul className="cell-fields">
            {fields.map(({ path, preview }) => (
              <li key={path}>
                <code title={preview}>{path}</code>
                <span>{preview}</span>
                <button
                  disabled={pending !== undefined}
                  onClick={() => void addFieldColumn(path)}
                  type="button"
                >
                  {pending === `field:${path}` ? 'Adding…' : '+ Column'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h3>Runs ({history?.runs.length ?? 0})</h3>
        <ol className="cell-runs">
          {history?.runs.map((run) => (
            <li data-status={run.status} key={run.id}>
              <div>
                <strong>{run.status}</strong>
                <time dateTime={run.createdAt}>
                  {new Date(run.createdAt).toLocaleString()}
                </time>
              </div>
              <small>
                {run.connectorId}@{run.connectorVersion} · {run.actionId}
                {run.artifactSha256
                  ? ` · sha ${run.artifactSha256.slice(0, 12)}`
                  : ''}
              </small>
              <small>
                {run.latencyMs !== null
                  ? `${run.latencyMs.toLocaleString()} ms`
                  : '—'}
                {run.providerUnits?.totalTokens !== undefined
                  ? ` · ${run.providerUnits.totalTokens.toLocaleString()} tokens`
                  : ''}
                {run.attempt > 1 ? ` · ${run.attempt} attempts` : ''}
              </small>
              {run.errorMessage ? (
                <small className="run-error">{run.errorMessage}</small>
              ) : null}
              {run.value ? (
                <>
                  <pre>{formatValue(run.value)}</pre>
                  {!sameValue(run.value, current) ? (
                    <button
                      disabled={pending !== undefined}
                      onClick={() => void restore(run)}
                      type="button"
                    >
                      {pending === run.id ? 'Restoring…' : 'Restore this value'}
                    </button>
                  ) : (
                    <small>Current value</small>
                  )}
                </>
              ) : null}
            </li>
          ))}
        </ol>
        {history && history.runs.length === 0 ? (
          <p className="muted">This cell has not run yet.</p>
        ) : null}
      </section>
    </aside>
  );
}

function sameValue(
  left: CellValue | null | undefined,
  right: CellValue | null | undefined
) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

function formatValue(value: CellValue | null | undefined): string {
  if (!value || value.type === 'empty') return '—';
  return typeof value.value === 'string'
    ? value.value
    : JSON.stringify(value.value, null, 2);
}

/** Leaf paths such as `data.emails.0.value`, depth ≤ 4, at most 40 entries. */
function leafPaths(value: unknown): Array<{ path: string; preview: string }> {
  const out: Array<{ path: string; preview: string }> = [];
  const walk = (node: unknown, path: string[], depth: number) => {
    if (out.length >= 40) return;
    if (node !== null && typeof node === 'object' && depth < 4) {
      const entries = Array.isArray(node)
        ? node.slice(0, 3).map((item, index) => [String(index), item] as const)
        : Object.entries(node);
      for (const [key, child] of entries)
        walk(child, [...path, key], depth + 1);
      return;
    }
    if (path.length === 0 || node === null || node === '') return;
    const preview = typeof node === 'string' ? node : JSON.stringify(node);
    out.push({ path: path.join('.'), preview: preview.slice(0, 80) });
  };
  walk(value, [], 0);
  return out;
}
