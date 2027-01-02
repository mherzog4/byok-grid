'use client';

import type { InstalledSandboxConnectorSummary } from '@byok-table/connectors';
import { useState } from 'react';

/** Browse the operator's signed registry and install connectors into this workspace. */
export function MarketplacePanel({
  available,
  initialInstalled,
  workspaceId,
}: {
  available: readonly InstalledSandboxConnectorSummary[];
  initialInstalled: string[];
  workspaceId: string;
}) {
  const [installed, setInstalled] = useState(new Set(initialInstalled));
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState<string>();
  const [query, setQuery] = useState('');
  const visible = available.filter((connector) =>
    `${connector.displayName} ${connector.description}`
      .toLowerCase()
      .includes(query.toLowerCase())
  );

  async function toggle(connectorId: string, install: boolean) {
    setPending(connectorId);
    setError(undefined);
    const response = await fetch(
      `/api/workspaces/${workspaceId}/connector-installs`,
      {
        body: JSON.stringify({ connectorId, installed: install }),
        headers: { 'content-type': 'application/json' },
        method: 'PUT',
      }
    );
    setPending(undefined);
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      return setError(body.error ?? 'The change could not be saved.');
    }
    const next = new Set(installed);
    if (install) next.add(connectorId);
    else next.delete(connectorId);
    setInstalled(next);
  }

  return (
    <section className="enrichment-config marketplace-panel">
      <div className="credential-heading">
        <div>
          <p className="eyebrow">MARKETPLACE</p>
          <h2>Community connectors</h2>
        </div>
        <p>
          The operator signs this list (BYOK_GRID_CONNECTOR_REGISTRY_PATH).
          Installing adds a connector to this workspace&apos;s column catalog.
          It never adds code to the server.
        </p>
      </div>
      {available.length === 0 ? (
        <p className="credential-empty">
          This server has no signed community registry.
        </p>
      ) : (
        <>
          <input
            aria-label="Search connectors"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search connectors"
            value={query}
          />
          <ul className="marketplace-list">
            {visible.map((connector) => {
              const isInstalled = installed.has(connector.id);
              return (
                <li key={`${connector.id}@${connector.version}`}>
                  <div>
                    <strong>{connector.displayName}</strong> v
                    {connector.version}
                    <p>{connector.description}</p>
                    <small>
                      {connector.publisherKeyIds.length
                        ? `Signed by ${connector.publisherKeyIds.join(', ')}`
                        : 'Unsigned (allowed by the operator)'}
                      {' · sha '}
                      {connector.artifactSha256.slice(0, 12)}
                      {' · hosts '}
                      {[
                        ...new Set(
                          connector.actions.flatMap((action) => action.hosts)
                        ),
                      ].join(', ') || 'none'}
                    </small>
                  </div>
                  <button
                    disabled={pending === connector.id}
                    onClick={() => void toggle(connector.id, !isInstalled)}
                    type="button"
                  >
                    {isInstalled ? 'Remove' : 'Install'}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {error ? <p role="alert">{error}</p> : null}
    </section>
  );
}
