'use client';

import type {
  SqliteAssistantQuestion,
  SqliteCredentialMetadata,
} from '@byok-table/db';
import { isLlmTextConnector } from '@byok-table/domain';
import { type FormEvent, useEffect, useState } from 'react';

/** "Ask this table": questions go to the worker, which holds the keys. */
export function AssistantPanel({
  credentials,
  localModelAvailable,
  tableId,
  workspaceId,
}: {
  credentials: SqliteCredentialMetadata[];
  localModelAvailable: boolean;
  tableId: string;
  workspaceId: string;
}) {
  const choices = [
    ...credentials
      .filter(
        (credential) =>
          !credential.revokedAt && isLlmTextConnector(credential.connectorId)
      )
      .map((credential) => ({
        connectorId: credential.connectorId,
        credentialId: credential.id as string | null,
        label: `${credential.name} (${credential.connectorId})`,
      })),
    ...(localModelAvailable
      ? [
          {
            connectorId: 'local_model',
            credentialId: null,
            label: 'Local model',
          },
        ]
      : []),
  ];
  const [choice, setChoice] = useState(0);
  const [items, setItems] = useState<SqliteAssistantQuestion[]>([]);
  const [error, setError] = useState<string>();
  const [reloadKey, setReloadKey] = useState(0);
  const url = `/api/workspaces/${workspaceId}/tables/${tableId}/assistant`;
  const waiting = items.some(
    (item) => item.status === 'queued' || item.status === 'running'
  );

  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then(
        (response) =>
          response.json() as Promise<
            SqliteAssistantQuestion[] | { error: string }
          >
      )
      .then((body) => {
        if (cancelled) return;
        if (Array.isArray(body)) setItems(body);
        else setError(body.error);
      })
      .catch(
        () => !cancelled && setError('The conversation could not be loaded.')
      );
    return () => {
      cancelled = true;
    };
  }, [url, reloadKey]);

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setReloadKey((key) => key + 1), 2_000);
    return () => clearTimeout(timer);
  }, [waiting, items]);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const selected = choices[choice];
    if (!selected) return;
    setError(undefined);
    const response = await fetch(url, {
      body: JSON.stringify({
        connectorId: selected.connectorId,
        credentialId: selected.credentialId,
        question: String(new FormData(form).get('question') ?? ''),
      }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok)
      return setError(body.error ?? 'The question could not be sent.');
    form.reset();
    setReloadKey((key) => key + 1);
  }

  return (
    <section className="enrichment-config assistant-panel">
      <div className="credential-heading">
        <div>
          <p className="eyebrow">ASK THIS TABLE</p>
          <h2>Chat with your data</h2>
        </div>
        <p>
          The worker sends the first 200 rows and your question to the chosen
          provider. Answers count toward its budget. Nothing in the table
          changes.
        </p>
      </div>
      <ol className="assistant-log">
        {items.map((item) => (
          <li key={item.id}>
            <p className="assistant-question">{item.question}</p>
            {item.status === 'succeeded' ? (
              <p className="assistant-answer">{item.answer}</p>
            ) : item.status === 'failed' ? (
              <p role="alert">{item.errorMessage}</p>
            ) : (
              <p className="muted">
                Thinking… (the workflow worker must be running)
              </p>
            )}
            {item.totalTokens ? (
              <small>
                {item.totalTokens} tokens · {item.connectorId}
              </small>
            ) : null}
          </li>
        ))}
      </ol>
      {choices.length === 0 ? (
        <p className="credential-empty">
          Add an AI key in Connections to ask questions.
        </p>
      ) : (
        <form className="enrichment-form" method="post" onSubmit={ask}>
          <label>
            Provider
            <select
              onChange={(event) => setChoice(Number(event.target.value))}
              value={choice}
            >
              {choices.map((item, index) => (
                <option
                  key={`${item.connectorId}:${item.credentialId}`}
                  value={index}
                >
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Question
            <textarea maxLength={2_000} name="question" required rows={3} />
          </label>
          <button disabled={waiting} type="submit">
            {waiting ? 'Waiting for the answer…' : 'Ask'}
          </button>
        </form>
      )}
      {error ? <p role="alert">{error}</p> : null}
    </section>
  );
}
