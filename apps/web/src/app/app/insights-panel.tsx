'use client';

import type {
  GridSnapshot,
  SqliteColumnEvaluation,
  SqliteProviderSpend,
  SqliteWaterfallInsights,
} from '@byok-table/db';
import { type FormEvent, useEffect, useState } from 'react';

type Columns = GridSnapshot['columns'];

/** Quality and spend: labeled-row evaluations, adaptive waterfalls, BYOK budgets. */
export function InsightsPanel({
  columns,
  initialSpend,
  tableId,
  workspaceId,
}: {
  columns: Columns;
  initialSpend: SqliteProviderSpend[];
  tableId: string;
  workspaceId: string;
}) {
  const tableUrl = `/api/workspaces/${workspaceId}/tables/${tableId}`;
  return (
    <>
      <EvaluationSection columns={columns} tableUrl={tableUrl} />
      <WaterfallSection columns={columns} tableUrl={tableUrl} />
      <BudgetSection initial={initialSpend} workspaceId={workspaceId} />
    </>
  );
}

function EvaluationSection({
  columns,
  tableUrl,
}: {
  columns: Columns;
  tableUrl: string;
}) {
  const inputs = columns.filter((column) => column.kind === 'input');
  const candidates = columns.filter(
    (column) => column.kind === 'connector' || column.kind === 'formula'
  );
  const defaultExpected =
    inputs.find((column) =>
      /expect|label|truth|answer|correct/i.test(column.name)
    ) ?? inputs.at(-1);
  const [result, setResult] = useState<SqliteColumnEvaluation>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function evaluate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError(undefined);
    try {
      const response = await fetch(`${tableUrl}/evaluations`, {
        body: JSON.stringify({
          candidateColumnIds: data.getAll('candidate').map(String),
          expectedColumnId: String(data.get('expected')),
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      });
      const body = (await response.json()) as SqliteColumnEvaluation & {
        error?: string;
      };
      if (!response.ok) throw new Error(body.error ?? 'The evaluation failed.');
      setResult(body);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'The evaluation failed.'
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="insight-panel">
      <p className="eyebrow">EVALUATE</p>
      <h2>Score AI columns on known answers</h2>
      <p className="muted">
        Put the correct answer in an input column for a few rows. Run each
        candidate column on those rows, then compare accuracy and tokens before
        you run the full table.
      </p>
      {inputs.length === 0 || candidates.length === 0 ? (
        <p className="muted">
          Add an input column for answers and at least one AI or formula column.
        </p>
      ) : (
        <form method="post" onSubmit={evaluate}>
          <label>
            Expected answers
            <select defaultValue={defaultExpected?.id} name="expected" required>
              {inputs.map((column) => (
                <option key={column.id} value={column.id}>
                  {column.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend>Candidates</legend>
            {candidates.map((column, index) => (
              <label className="checkbox-row" key={column.id}>
                <input
                  defaultChecked={index < 2}
                  name="candidate"
                  type="checkbox"
                  value={column.id}
                />
                {column.name}
              </label>
            ))}
          </fieldset>
          <button disabled={pending} type="submit">
            {pending ? 'Scoring…' : 'Score columns'}
          </button>
        </form>
      )}
      {error ? (
        <p className="grid-error" role="alert">
          {error}
        </p>
      ) : null}
      {result ? (
        <>
          <p className="muted">{result.labeledRows} labeled rows.</p>
          <table className="insight-table">
            <thead>
              <tr>
                <th>Column</th>
                <th>Accuracy</th>
                <th>Tokens</th>
                <th>Latency</th>
              </tr>
            </thead>
            <tbody>
              {[...result.candidates]
                .sort(
                  (left, right) =>
                    (right.accuracy ?? -1) - (left.accuracy ?? -1)
                )
                .map((candidate) => (
                  <tr key={candidate.columnId}>
                    <td>{candidate.name}</td>
                    <td>
                      {candidate.accuracy === null
                        ? 'not run'
                        : `${Math.round(candidate.accuracy * 100)}% (${candidate.correct}/${candidate.compared})`}
                      {candidate.missing ? (
                        <small> · {candidate.missing} missing</small>
                      ) : null}
                    </td>
                    <td>{candidate.totalTokens.toLocaleString()}</td>
                    <td>
                      {candidate.averageLatencyMs === null
                        ? '—'
                        : `${candidate.averageLatencyMs} ms`}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          {result.candidates.some(
            (candidate) => candidate.mismatches.length
          ) ? (
            <details>
              <summary>Wrong answers</summary>
              {result.candidates.map((candidate) =>
                candidate.mismatches.length ? (
                  <div key={candidate.columnId}>
                    <strong>{candidate.name}</strong>
                    <ul>
                      {candidate.mismatches.map((miss) => (
                        <li key={miss.rowId}>
                          expected <code>{miss.expected}</code>, got{' '}
                          <code>{miss.actual}</code>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null
              )}
            </details>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function WaterfallSection({
  columns,
  tableUrl,
}: {
  columns: Columns;
  tableUrl: string;
}) {
  const [insights, setInsights] =
    useState<Array<SqliteWaterfallInsights & { column: Columns[number] }>>();
  const [error, setError] = useState<string>();
  const connectorIds = columns
    .filter((column) => column.kind === 'connector')
    .map((column) => column.id)
    .join(',');

  useEffect(() => {
    let cancelled = false;
    const connectorColumns = columns.filter(
      (column) => column.kind === 'connector'
    );
    // ponytail: one request per connector column; non-waterfalls answer 422 and drop out.
    void Promise.all(
      connectorColumns.map(async (column) => {
        const response = await fetch(
          `${tableUrl}/columns/${column.id}/waterfall-insights`,
          {
            cache: 'no-store',
          }
        );
        return response.ok
          ? { ...((await response.json()) as SqliteWaterfallInsights), column }
          : null;
      })
    ).then((items) => {
      if (!cancelled) setInsights(items.filter((item) => item !== null));
    });
    return () => {
      cancelled = true;
    };
    // connectorIds is the stable dependency for the column list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectorIds, tableUrl]);

  async function applyOrder(columnId: string, providerIds: string[]) {
    setError(undefined);
    const response = await fetch(
      `${tableUrl}/columns/${columnId}/waterfall-insights`,
      {
        body: JSON.stringify({ providerIds }),
        headers: { 'content-type': 'application/json' },
        method: 'PUT',
      }
    );
    if (!response.ok) {
      setError(
        ((await response.json()) as { error?: string }).error ??
          'The order was not saved.'
      );
      return;
    }
    setInsights((current) =>
      current?.map((item) =>
        item.column.id === columnId
          ? { ...item, currentOrder: providerIds }
          : item
      )
    );
  }

  if (!insights?.length) return null;
  return (
    <section className="insight-panel">
      <p className="eyebrow">WATERFALLS</p>
      <h2>Provider hit rates</h2>
      {error ? (
        <p className="grid-error" role="alert">
          {error}
        </p>
      ) : null}
      {insights.map((item) => {
        const byId = new Map(
          item.providers.map((provider) => [provider.providerId, provider])
        );
        const changed = item.suggestedOrder.join() !== item.currentOrder.join();
        return (
          <div key={item.column.id}>
            <h3>{item.column.name}</h3>
            <table className="insight-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Provider</th>
                  <th>Hit rate</th>
                  <th>Tries</th>
                  <th>Errors</th>
                </tr>
              </thead>
              <tbody>
                {item.currentOrder.map((id, index) => {
                  const provider = byId.get(id);
                  return provider ? (
                    <tr key={id}>
                      <td>{index + 1}</td>
                      <td>{provider.name}</td>
                      <td>
                        {provider.attempts
                          ? `${Math.round((provider.matches / provider.attempts) * 100)}%`
                          : '—'}
                      </td>
                      <td>{provider.attempts}</td>
                      <td>{provider.errors}</td>
                    </tr>
                  ) : null;
                })}
              </tbody>
            </table>
            {changed ? (
              <p>
                Suggested order:{' '}
                {item.suggestedOrder
                  .map((id) => byId.get(id)?.name)
                  .join(' → ')}
                .{' '}
                <button
                  onClick={() =>
                    void applyOrder(item.column.id, item.suggestedOrder)
                  }
                  type="button"
                >
                  Apply
                </button>
              </p>
            ) : (
              <p className="muted">
                The order is already the best for the measured hit rates (20+
                tries per provider).
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}

function BudgetSection({
  initial,
  workspaceId,
}: {
  initial: SqliteProviderSpend[];
  workspaceId: string;
}) {
  const [spend, setSpend] = useState(initial);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const url = `/api/workspaces/${workspaceId}/budgets`;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const read = (name: string) => {
      const value = String(data.get(name) ?? '').trim();
      return value === '' ? null : Number(value);
    };
    setPending(true);
    setError(undefined);
    try {
      const response = await fetch(url, {
        body: JSON.stringify({
          connectorId: String(data.get('connectorId')),
          maxRequests: read('maxRequests'),
          maxTokens: read('maxTokens'),
          period: String(data.get('period')),
        }),
        headers: { 'content-type': 'application/json' },
        method: 'PUT',
      });
      const body = (await response.json()) as
        SqliteProviderSpend[] | { error?: string };
      if (!response.ok || !Array.isArray(body)) {
        throw new Error(
          ('error' in body && body.error) || 'The budget was not saved.'
        );
      }
      setSpend(body);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'The budget was not saved.'
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="insight-panel">
      <p className="eyebrow">BUDGETS</p>
      <h2>Spend on your own keys</h2>
      <p className="muted">
        The worker stops a provider when its budget is used up. Budget periods
        start at 00:00 UTC.
      </p>
      {spend.length ? (
        <ul className="spend-meters">
          {spend.map((item) => (
            <li key={`${item.connectorId}:${item.period}`}>
              <strong>{item.connectorId}</strong> · this {item.period}
              <Meter
                label="requests"
                limit={item.budget?.maxRequests ?? null}
                used={item.requests}
              />
              <Meter
                label="tokens"
                limit={item.budget?.maxTokens ?? null}
                used={item.tokens}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No provider calls yet.</p>
      )}
      <form className="budget-form" method="post" onSubmit={save}>
        <label>
          Provider
          <input
            defaultValue="openai"
            list="budget-providers"
            name="connectorId"
            pattern="[a-z0-9][a-z0-9_\-]{0,63}"
            required
          />
          <datalist id="budget-providers">
            {[
              'openai',
              'anthropic',
              'openrouter',
              'hunter',
              'http',
              'http_waterfall',
            ].map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
        </label>
        <label>
          Period
          <select name="period">
            <option value="day">Day</option>
            <option value="month">Month</option>
          </select>
        </label>
        <label>
          Max requests
          <input
            min={0}
            name="maxRequests"
            placeholder="No limit"
            type="number"
          />
        </label>
        <label>
          Max tokens
          <input
            min={0}
            name="maxTokens"
            placeholder="No limit"
            type="number"
          />
        </label>
        <button disabled={pending} type="submit">
          {pending ? 'Saving…' : 'Save budget'}
        </button>
        <small>Leave both limits empty to remove the budget.</small>
      </form>
      {error ? (
        <p className="grid-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function Meter({
  label,
  limit,
  used,
}: {
  label: string;
  limit: number | null;
  used: number;
}) {
  return (
    <div className="spend-meter">
      <span>
        {used.toLocaleString()} {label}
        {limit !== null ? ` of ${limit.toLocaleString()}` : ''}
      </span>
      {limit !== null ? (
        <meter
          high={limit * 0.8}
          max={Math.max(limit, 1)}
          min={0}
          value={Math.min(used, limit)}
        />
      ) : null}
    </div>
  );
}
