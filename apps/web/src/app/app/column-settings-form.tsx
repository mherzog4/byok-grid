'use client';

import type { RunCondition } from '@byok-table/domain';
import type { SqliteGridSnapshot } from '@byok-table/db';
import { type FormEvent, useEffect, useState } from 'react';

interface ColumnSettings {
  editable: boolean;
  literalInputs: Record<string, unknown>;
  name: string;
  runCondition: RunCondition | null;
}

const operators: Array<[RunCondition['operator'], string]> = [
  ['is_not_empty', 'is not empty'],
  ['is_empty', 'is empty'],
  ['equals', 'equals'],
  ['not_equals', 'does not equal'],
  ['contains', 'contains'],
];

/** Edit a column in place: rename, "only run if", and prompt/model inputs. */
export function ColumnSettingsForm({
  columns,
  initialColumnId,
  tableId,
  workspaceId,
}: {
  columns: SqliteGridSnapshot['columns'];
  initialColumnId: string | undefined;
  tableId: string;
  workspaceId: string;
}) {
  const [columnId, setColumnId] = useState(
    columns.find((column) => column.id === initialColumnId)?.id ??
      columns.find((column) => column.kind === 'connector')?.id ??
      columns[0]?.id ??
      ''
  );
  const [settings, setSettings] = useState<ColumnSettings>();
  const [operator, setOperator] =
    useState<RunCondition['operator']>('is_not_empty');
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const base = `/api/workspaces/${workspaceId}/tables/${tableId}/columns/${columnId}`;

  useEffect(() => {
    if (!columnId) return;
    let cancelled = false;
    fetch(base)
      .then(
        (response) =>
          response.json() as Promise<ColumnSettings & { error?: string }>
      )
      .then((body) => {
        if (cancelled) return;
        if (body.error) return setError(body.error);
        setSettings(body);
        setOperator(body.runCondition?.operator ?? 'is_not_empty');
        setError(undefined);
      })
      .catch(
        () => !cancelled && setError('The column settings could not be loaded.')
      );
    return () => {
      cancelled = true;
    };
  }, [base, columnId]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings) return;
    const data = new FormData(event.currentTarget);
    const conditionColumnId = String(data.get('conditionColumnId') ?? '');
    const body: Record<string, unknown> = {
      name: String(data.get('name') ?? ''),
    };
    if (settings.editable) {
      body.runCondition = conditionColumnId
        ? {
            columnId: conditionColumnId,
            operator,
            value: String(data.get('conditionValue') ?? ''),
          }
        : null;
      body.literalInputs = Object.fromEntries(
        Object.entries(settings.literalInputs).map(([key, original]) => {
          const raw = String(data.get(`literal:${key}`) ?? '');
          if (typeof original === 'string') return [key, raw];
          try {
            return [key, JSON.parse(raw) as unknown];
          } catch {
            return [key, raw];
          }
        })
      );
    }
    setPending(true);
    setError(undefined);
    const response = await fetch(base, {
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
      method: 'PATCH',
    });
    if (response.ok) return window.location.reload();
    const failure = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    setError(failure.error ?? 'The column could not be saved.');
    setPending(false);
  }

  if (columns.length === 0) return null;
  const otherColumns = columns.filter((column) => column.id !== columnId);

  return (
    <section className="enrichment-config" id="column-settings">
      <div className="credential-heading">
        <div>
          <p className="eyebrow">EDIT COLUMN</p>
          <h2>Change a column</h2>
        </div>
        <p>
          Rename a column, change its prompt or model, or let it run only on
          matching rows.
        </p>
      </div>
      <form
        className="enrichment-form"
        key={`${columnId}:${settings?.name ?? ''}`}
        method="post"
        onSubmit={save}
      >
        <label>
          Column
          <select
            onChange={(event) => setColumnId(event.target.value)}
            value={columnId}
          >
            {columns.map((column) => (
              <option key={column.id} value={column.id}>
                {column.name}
              </option>
            ))}
          </select>
        </label>
        {settings ? (
          <>
            <label>
              Name
              <input
                defaultValue={settings.name}
                maxLength={120}
                name="name"
                required
              />
            </label>
            {settings.editable ? (
              <>
                <fieldset className="run-condition-fields">
                  <legend>Only run if</legend>
                  <select
                    defaultValue={settings.runCondition?.columnId ?? ''}
                    name="conditionColumnId"
                  >
                    <option value="">Every row (no condition)</option>
                    {otherColumns.map((column) => (
                      <option key={column.id} value={column.id}>
                        {column.name}
                      </option>
                    ))}
                  </select>
                  <select
                    onChange={(event) =>
                      setOperator(
                        event.target.value as RunCondition['operator']
                      )
                    }
                    value={operator}
                  >
                    {operators.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {operator === 'is_empty' ||
                  operator === 'is_not_empty' ? null : (
                    <input
                      defaultValue={settings.runCondition?.value ?? ''}
                      maxLength={500}
                      name="conditionValue"
                      placeholder="Value (case is ignored)"
                      required
                    />
                  )}
                  <small>
                    A row that does not match is skipped. It costs nothing.
                  </small>
                </fieldset>
                {Object.entries(settings.literalInputs).map(([key, value]) => (
                  <label key={key}>
                    {key}
                    <textarea
                      defaultValue={
                        typeof value === 'string'
                          ? value
                          : JSON.stringify(value)
                      }
                      name={`literal:${key}`}
                      rows={
                        key.includes('prompt') || key.includes('instruction')
                          ? 4
                          : 1
                      }
                    />
                  </label>
                ))}
              </>
            ) : (
              <p className="muted">
                Only the name of this column type can change here.
              </p>
            )}
            <button disabled={pending} type="submit">
              {pending ? 'Saving…' : 'Save column'}
            </button>
          </>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
      </form>
    </section>
  );
}
