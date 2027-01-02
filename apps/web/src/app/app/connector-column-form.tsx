'use client';

import type {
  ConnectorCapability,
  ConnectorLiteralInputField,
} from '@byok-table/connectors';
import type {
  SqliteCredentialMetadata,
  SqliteGridSnapshot,
} from '@byok-table/db';
import type { ConnectorActionReadiness } from '@/lib/connector-readiness';
import { type FormEvent, useState } from 'react';

export function ConnectorColumnForm({
  columns,
  connectors,
  credentials,
  initialSelection,
  readiness,
  tableId,
  workspaceId,
}: {
  columns: SqliteGridSnapshot['columns'];
  connectors: readonly ConnectorCapability[];
  credentials: SqliteCredentialMetadata[];
  initialSelection?: string | undefined;
  readiness: ConnectorActionReadiness[];
  tableId: string;
  workspaceId: string;
}) {
  const actions = connectors.flatMap((connector) =>
    connector.actions.map((action) => ({
      action,
      connector,
      unsupportedReason: connectorUnsupportedReason(connector.id),
    }))
  );
  const initialAction =
    actions.find(({ unsupportedReason }) => !unsupportedReason) ?? actions[0];
  const [selection, setSelection] = useState(
    initialSelection &&
      actions.some(
        ({ action, connector }) =>
          `${connector.id}:${action.id}` === initialSelection
      )
      ? initialSelection
      : initialAction
        ? `${initialAction.connector.id}:${initialAction.action.id}`
        : ''
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const selected =
    actions.find(
      ({ action, connector }) => `${connector.id}:${action.id}` === selection
    ) ?? initialAction;
  const sourceColumns = columns.filter((column) => column.kind !== 'function');
  const selectedReadiness = selected
    ? readiness.find(
        (item) =>
          item.connectorId === selected.connector.id &&
          item.actionId === selected.action.id
      )
    : undefined;
  const activeCredentials = selected
    ? credentials.filter(
        (credential) =>
          !credential.revokedAt &&
          credential.connectorId === selected.connector.id
      )
    : [];

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || selected.unsupportedReason) return;
    const data = new FormData(event.currentTarget);
    const credentialId = String(data.get('credentialId') ?? '');

    setPending(true);
    setError(undefined);
    try {
      const inputBindings = Object.fromEntries(
        selected.action.inputFields.flatMap((field) => {
          const rawValue = String(data.get(`binding:${field.key}`) ?? '');
          if (!field.required && rawValue === '') return [];
          return [
            [
              field.key,
              field.source === 'column'
                ? { columnId: rawValue, kind: 'column' as const }
                : {
                    kind: 'literal' as const,
                    value: parseLiteralValue(field, rawValue),
                  },
            ] as const,
          ];
        })
      );
      const response = await fetch(
        `/api/workspaces/${workspaceId}/tables/${tableId}/columns/connector`,
        {
          body: JSON.stringify({
            actionId: selected.action.id,
            connectorId: selected.connector.id,
            credentialId: credentialId || null,
            inputBindings,
            name: String(data.get('name') ?? ''),
            runMode: String(data.get('runMode') ?? 'manual'),
          }),
          headers: { 'content-type': 'application/json' },
          method: 'POST',
        }
      );
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        throw new Error(
          body.error ?? 'The connector column could not be created.'
        );
      }
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
      setPending(false);
    }
  }

  if (!selected) return null;

  return (
    <section className="enrichment-config">
      <div className="credential-heading">
        <div>
          <p className="eyebrow">CONNECTOR CATALOG</p>
          <h2>Add a provider action</h2>
        </div>
        <p>{selected.connector.description}</p>
      </div>
      <form className="enrichment-form" method="post" onSubmit={create}>
        <label>
          Provider action
          <select
            onChange={(event) => setSelection(event.target.value)}
            value={selection}
          >
            {actions.map(({ action, connector, unsupportedReason }) => (
              <option
                disabled={Boolean(unsupportedReason)}
                key={`${connector.id}:${action.id}`}
                value={`${connector.id}:${action.id}`}
              >
                {connector.displayName} · {action.name}
                {unsupportedReason ? ` — ${unsupportedReason}` : ''}
              </option>
            ))}
          </select>
          <span className="field-hint">
            {selected.connector.id}@{selected.connector.version} · protocol{' '}
            {selected.connector.protocolVersion} · output{' '}
            {selected.action.cellOutput.valueType} ·{' '}
            {resultSemanticsLabel(selected.action.resultSemantics)} · manifest{' '}
            {selected.connector.manifestSha256.slice(0, 12)}…
          </span>
        </label>
        {actions.some(({ connector }) => connector.id === 'http') ? (
          <p className="field-hint">
            Generic HTTP uses its dedicated safe lookup configuration.{' '}
            <a href="#http-column-form">Configure Generic HTTP</a>.
          </p>
        ) : null}
        <label>
          Result column name
          <input
            defaultValue={`${selected.connector.displayName} ${selected.action.name}`}
            key={selection}
            name="name"
            required
          />
        </label>
        {selected.action.inputFields.map((field) => {
          const fieldName = `binding:${field.key}`;
          return (
            <label key={field.key} title={field.description}>
              {field.label}
              {field.source === 'column' ? (
                <select name={fieldName} required={field.required}>
                  <option value="">Select a column</option>
                  {sourceColumns.map((column) => (
                    <option key={column.id} value={column.id}>
                      {column.name}
                    </option>
                  ))}
                </select>
              ) : field.options?.length ? (
                <select
                  defaultValue={stringifyLiteralDefault(field)}
                  name={fieldName}
                  required={field.required}
                >
                  {!field.required ? <option value="">Not set</option> : null}
                  {field.options.map((option) => (
                    <option
                      key={String(option.value)}
                      value={String(option.value)}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : field.multiline || field.valueType === 'json' ? (
                <textarea
                  defaultValue={stringifyLiteralDefault(field)}
                  name={fieldName}
                  required={field.required}
                  rows={field.multiline ? 4 : 2}
                />
              ) : (
                <input
                  defaultValue={stringifyLiteralDefault(field)}
                  name={fieldName}
                  required={field.required}
                  type={field.valueType === 'number' ? 'number' : 'text'}
                />
              )}
            </label>
          );
        })}
        <label>
          {selected.connector.credentialName}
          <select
            name="credentialId"
            required={selected.connector.credentialRequired}
          >
            {!selected.connector.credentialRequired ? (
              <option value="">No credential</option>
            ) : null}
            {activeCredentials.map((credential) => (
              <option key={credential.id} value={credential.id}>
                {credential.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Run behavior
          <select defaultValue="manual" name="runMode">
            <option value="manual">Manual only</option>
            <option value="on_change">Automatically when inputs change</option>
          </select>
          <span className="field-hint">
            Automatic runs may consume provider credits on every input change.
          </span>
        </label>
        <div className="enrichment-submit">
          {selectedReadiness && !selectedReadiness.ready ? (
            <p className="field-hint" data-status="warning">
              Readiness:{' '}
              {selectedReadiness.reasons.map(readinessLabel).join('; ')}.
            </p>
          ) : (
            <p className="field-hint" data-status="active">
              Readiness: configured for execution.
            </p>
          )}
          {selected.unsupportedReason ? (
            <p className="form-error">{selected.unsupportedReason}</p>
          ) : null}
          {activeCredentials.length === 0 &&
          selected.connector.credentialRequired ? (
            <p className="form-error">
              Save a {selected.connector.displayName} credential first.
            </p>
          ) : null}
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <button
            className="primary-action"
            disabled={
              pending ||
              Boolean(selected.unsupportedReason) ||
              (selected.connector.credentialRequired &&
                activeCredentials.length === 0)
            }
            type="submit"
          >
            {pending ? 'Creating…' : 'Add provider column'}
          </button>
        </div>
      </form>
    </section>
  );
}

function resultSemanticsLabel(
  semantics: ConnectorCapability['actions'][number]['resultSemantics']
): string {
  return semantics.kind === 'collection'
    ? 'collection-aware result'
    : 'always-match result';
}

function readinessLabel(
  reason: ConnectorActionReadiness['reasons'][number]
): string {
  return reason.replaceAll('_', ' ');
}

function connectorUnsupportedReason(connectorId: string): string | null {
  if (connectorId === 'http') {
    return 'Use the HTTPS lookup form for HTTP columns.';
  }
  if (connectorId === 'hubspot') {
    return 'Creation is blocked until this connector has a previous executable release for safe rollback.';
  }
  return null;
}

function parseLiteralValue(
  field: ConnectorLiteralInputField,
  rawValue: string
) {
  if (field.valueType === 'boolean') return rawValue === 'true';
  if (field.valueType === 'number') {
    const value = Number(rawValue);
    if (!Number.isFinite(value)) {
      throw new Error(`${field.label} must be a finite number.`);
    }
    return value;
  }
  if (field.valueType === 'json') {
    try {
      return JSON.parse(rawValue) as unknown;
    } catch {
      throw new Error(`${field.label} must contain valid JSON.`);
    }
  }
  return rawValue;
}

function stringifyLiteralDefault(field: ConnectorLiteralInputField): string {
  if (field.defaultValue === undefined) return '';
  return field.valueType === 'json'
    ? JSON.stringify(field.defaultValue)
    : String(field.defaultValue);
}
