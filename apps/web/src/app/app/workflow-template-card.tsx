'use client';

import type {
  SqliteCredentialMetadata,
  SqliteTemplateImportPreview,
  SqliteTemplateImportResult,
} from '@byok-table/db';
import type { ConnectorActionReadiness } from '../../lib/connector-readiness';
import {
  activeTemplateCredentials,
  applyByokGtmTemplate,
  BYOK_GTM_TEMPLATE_CARD,
  byokGtmReadinessAllowsInstall,
  previewByokGtmTemplate,
} from '../../lib/template-api';
import { useState } from 'react';

type CredentialSelections = Readonly<{
  hunter: string | null;
  openai: string | null;
}>;

/** Installs the built-in BYOK GTM template after readiness and credential review. */
export function WorkflowTemplateCard({
  credentials,
  onInstalledAction,
  readiness,
  workspaceId,
}: {
  credentials: readonly SqliteCredentialMetadata[];
  onInstalledAction: (result: SqliteTemplateImportResult) => void;
  readiness: readonly ConnectorActionReadiness[];
  workspaceId: string;
}) {
  const [selections, setSelections] = useState<CredentialSelections>({
    hunter: null,
    openai: null,
  });
  const [preview, setPreview] = useState<SqliteTemplateImportPreview>();
  const [installed, setInstalled] = useState<SqliteTemplateImportResult>();
  const [operation, setOperation] = useState<'install' | 'preview'>();
  const [error, setError] = useState<string>();
  const issueReadiness = BYOK_GTM_TEMPLATE_CARD.requirements.map(
    (requirement) => ({
      ...requirement,
      readiness: readiness.find(
        (item) =>
          item.connectorId === requirement.connectorId &&
          item.actionId === requirement.actionId
      ),
    })
  );
  const ready = byokGtmReadinessAllowsInstall(readiness);
  const credentialsSelected = Object.values(selections).every(
    (credentialId) => credentialId !== null
  );
  const canInstall =
    preview?.ready === true && ready && credentialsSelected && !operation;

  function selectCredential(
    connectorId: keyof CredentialSelections,
    credentialId: string
  ) {
    setSelections((current) => ({
      ...current,
      [connectorId]: credentialId || null,
    }));
    setPreview(undefined);
    setInstalled(undefined);
    setError(undefined);
  }

  async function previewTemplate() {
    setOperation('preview');
    setError(undefined);
    setInstalled(undefined);
    try {
      setPreview(await previewByokGtmTemplate(workspaceId, selections));
    } catch (cause) {
      setPreview(undefined);
      setError(
        cause instanceof Error ? cause.message : 'The preview could not load.'
      );
    } finally {
      setOperation(undefined);
    }
  }

  async function installTemplate() {
    if (!preview || !canInstall) return;
    setOperation('install');
    setError(undefined);
    try {
      const result = await applyByokGtmTemplate(workspaceId, {
        credentials: selections,
        digest: preview.digest,
      });
      setInstalled(result);
      onInstalledAction(result);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The template could not install.'
      );
    } finally {
      setOperation(undefined);
    }
  }

  return (
    <article className="workflow-template-card">
      <div className="workflow-template-heading">
        <div>
          <p className="eyebrow">STARTER TEMPLATE</p>
          <h2>{BYOK_GTM_TEMPLATE_CARD.title}</h2>
          <p>{BYOK_GTM_TEMPLATE_CARD.description}</p>
        </div>
        <span data-status={ready ? 'active' : 'warning'}>
          Issue #83 readiness: {ready ? 'Ready' : 'Blocked'}
        </span>
      </div>

      <div className="workflow-template-requirements">
        {issueReadiness.map((requirement) => {
          const choices = activeTemplateCredentials(
            credentials,
            requirement.connectorId
          );
          return (
            <label key={requirement.connectorId}>
              <span>
                {requirement.label}: {requirement.connectorId}@
                {requirement.connectorVersion} · {requirement.actionId}
              </span>
              <select
                aria-label={`${requirement.label} active credential`}
                onChange={(event) =>
                  selectCredential(requirement.connectorId, event.target.value)
                }
                value={selections[requirement.connectorId] ?? ''}
              >
                <option value="">Select an active credential</option>
                {choices.map((credential) => (
                  <option key={credential.id} value={credential.id}>
                    {credential.name}
                  </option>
                ))}
              </select>
              <small
                data-status={
                  requirement.readiness?.ready ? 'active' : 'warning'
                }
              >
                {requirement.readiness?.ready
                  ? 'Ready'
                  : `Blocked: ${readinessReasons(requirement.readiness?.reasons)}`}
              </small>
            </label>
          );
        })}
      </div>

      <ul className="workflow-template-boundary">
        {BYOK_GTM_TEMPLATE_CARD.boundary.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      {preview ? (
        <div className="workflow-template-preview" role="status">
          <p>
            Preview {preview.digest.slice(0, 12)}: {preview.resources.tables}{' '}
            tables, {preview.resources.rows} rows, {preview.resources.workflows}{' '}
            draft workflow.
          </p>
          {preview.unresolvedRequirements.length > 0 ? (
            <ul>
              {preview.unresolvedRequirements.map((requirement) => (
                <li key={requirement}>{requirement}</li>
              ))}
            </ul>
          ) : null}
          <details>
            <summary>Resources to create</summary>
            <ul>
              {preview.creates.tables.map((table) => (
                <li key={table.name}>
                  {table.name}: {table.columns.join(', ')} · {table.rows} rows
                </li>
              ))}
              {preview.creates.views.map((view) => (
                <li key={view}>View: {view}</li>
              ))}
              {preview.creates.workflows.map((workflow) => (
                <li key={workflow}>Workflow draft: {workflow}</li>
              ))}
            </ul>
          </details>
        </div>
      ) : null}

      <div className="workflow-template-actions">
        <button
          disabled={operation !== undefined}
          onClick={() => void previewTemplate()}
          type="button"
        >
          {operation === 'preview' ? 'Previewing…' : 'Preview template'}
        </button>
        <button
          disabled={!canInstall}
          onClick={() => void installTemplate()}
          type="button"
        >
          {operation === 'install' ? 'Installing…' : 'Install draft'}
        </button>
      </div>

      {installed ? (
        <div className="workflow-template-success" role="status">
          <strong>Draft installed. Review it before publishing.</strong>
          <a href={tableHref(workspaceId, installed.flow.source.id)}>
            Source table
          </a>
          {installed.flow.matched ? (
            <a href={tableHref(workspaceId, installed.flow.matched.id)}>
              Matched table
            </a>
          ) : null}
          {installed.flow.rejected ? (
            <a href={tableHref(workspaceId, installed.flow.rejected.id)}>
              Rejected table
            </a>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p className="grid-error" role="alert">
          {error}
        </p>
      ) : null}
    </article>
  );
}

function readinessReasons(reasons: readonly string[] | undefined): string {
  if (!reasons || reasons.length === 0) return 'readiness unavailable';
  return reasons.map((reason) => reason.replaceAll('_', ' ')).join('; ');
}

function tableHref(workspaceId: string, tableId: string): string {
  const query = new URLSearchParams({ table: tableId, workspace: workspaceId });
  return `/app?${query}`;
}
