'use client';

import type {
  SqliteCredentialMetadata,
  SqliteTemplateImportResult,
  SqliteWorkflowSummary,
  SqliteWorkspaceTableSummary,
} from '@byok-table/db';
import type { WorkflowDraftGraph, WorkflowGraph } from '@byok-table/domain';
import type { ConnectorActionReadiness } from '@/lib/connector-readiness';
import { useEffect, useRef, useState } from 'react';
import {
  WorkflowEditor,
  type WorkflowEditorResources,
  type WorkflowEditorSubmission,
} from './workflow-editor';
import {
  mergeWorkflowPickerResources,
  mergeWorkflowRunsAfterHistoryResponse,
  selectWorkflowRunAfterHistoryResponse,
  workflowRunAccessibleLabel,
  type WorkflowRunOverlay,
} from './workflow-editor-model';
import { WorkflowTemplateCard } from './workflow-template-card';

const emptyGraph: WorkflowDraftGraph = {
  edges: [],
  nodes: [],
  schemaVersion: 1,
  viewport: { x: 0, y: 0, zoom: 1 },
};

interface WorkflowRunView extends WorkflowRunOverlay {
  createdAt: string;
}

interface WorkflowRunPage {
  nextCursor: string | null;
  runs: WorkflowRunView[];
}

export function WorkflowPanel({
  credentials,
  initialWorkflows,
  readiness,
  resources,
  tables,
  workspaceId,
}: {
  credentials: readonly SqliteCredentialMetadata[];
  initialWorkflows: SqliteWorkflowSummary[];
  readiness: readonly ConnectorActionReadiness[];
  resources: WorkflowEditorResources;
  tables: SqliteWorkspaceTableSummary[];
  workspaceId: string;
}) {
  const [workflows, setWorkflows] = useState(initialWorkflows);
  const [installedColumns, setInstalledColumns] = useState<
    WorkflowEditorResources['columns']
  >([]);
  const [installedTables, setInstalledTables] = useState<
    WorkflowEditorResources['tables']
  >([]);
  const [activeId, setActiveId] = useState(initialWorkflows[0]?.id);
  const [error, setError] = useState<string>();
  const [running, setRunning] = useState(false);
  const [runs, setRuns] = useState<WorkflowRunView[]>([]);
  const [nextRunCursor, setNextRunCursor] = useState<string | null>(null);
  const [loadingMoreRuns, setLoadingMoreRuns] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<string>();
  const [runSelectionRevision, setRunSelectionRevision] = useState(0);
  const active = workflows.find((workflow) => workflow.id === activeId);
  const availableColumns = mergeWorkflowPickerResources(
    resources.columns,
    installedColumns
  );
  const availableTables = mergeWorkflowPickerResources(tables, installedTables);
  const selectedRun = runs.find((run) => run.id === selectedRunId);
  const activeIdRef = useRef(activeId);
  const runRequestTokenRef = useRef(0);
  const runSelectionRevisionRef = useRef(0);
  const selectedRunIdRef = useRef<string | undefined>(undefined);
  const collectionUrl = `/api/workspaces/${workspaceId}/workflows`;

  useEffect(() => {
    if (!activeId) return;
    const controller = new AbortController();
    const requestToken = ++runRequestTokenRef.current;
    const requestSelectionRevision = runSelectionRevisionRef.current;
    void requestWorkflowRuns(
      `${collectionUrl}/${activeId}/runs?limit=5`,
      controller.signal
    )
      .then((page) => {
        if (requestToken !== runRequestTokenRef.current) return;
        const currentSelectionRevision = runSelectionRevisionRef.current;
        setRuns((current) =>
          mergeWorkflowRunsAfterHistoryResponse({
            currentRunId: selectedRunIdRef.current,
            currentRuns: current,
            currentSelectionRevision,
            pageRuns: page.runs,
            requestSelectionRevision,
          })
        );
        setNextRunCursor(page.nextCursor);
        const nextSelectedRunId = selectWorkflowRunAfterHistoryResponse({
          currentRunId: selectedRunIdRef.current,
          currentSelectionRevision,
          pageRunIds: page.runs.map((run) => run.id),
          requestSelectionRevision,
        });
        selectedRunIdRef.current = nextSelectedRunId;
        setSelectedRunId(nextSelectedRunId);
      })
      .catch((cause) => {
        if (
          requestToken === runRequestTokenRef.current &&
          !(cause instanceof DOMException && cause.name === 'AbortError')
        ) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Run history could not load.'
          );
        }
      });
    return () => controller.abort();
  }, [activeId, collectionUrl]);

  function selectRun(runId: string | undefined) {
    selectedRunIdRef.current = runId;
    setSelectedRunId(runId);
    runSelectionRevisionRef.current += 1;
    setRunSelectionRevision(runSelectionRevisionRef.current);
  }

  function replaceWorkflow(workflow: SqliteWorkflowSummary) {
    if (!workflows.some((item) => item.id === workflow.id)) {
      setRuns([]);
      setNextRunCursor(null);
      selectRun(undefined);
    }
    setWorkflows((current) => {
      const found = current.some((item) => item.id === workflow.id);
      return found
        ? current.map((item) => (item.id === workflow.id ? workflow : item))
        : [workflow, ...current];
    });
    selectWorkflow(workflow.id);
    return workflow;
  }

  function selectWorkflow(workflowId: string | undefined) {
    if (activeIdRef.current !== workflowId) runRequestTokenRef.current += 1;
    activeIdRef.current = workflowId;
    setActiveId(workflowId);
  }

  function installTemplate(result: SqliteTemplateImportResult) {
    setInstalledColumns((current) =>
      mergeWorkflowPickerResources(current, result.columns)
    );
    setInstalledTables((current) =>
      mergeWorkflowPickerResources(current, result.tables)
    );
    replaceWorkflow(result.workflow);
  }

  async function save(submission: WorkflowEditorSubmission) {
    setError(undefined);
    if (!active) {
      return replaceWorkflow(
        await requestWorkflow(collectionUrl, {
          body: submission,
          method: 'POST',
        })
      );
    }
    return replaceWorkflow(
      await requestWorkflow(`${collectionUrl}/${active.id}`, {
        body: {
          expectedRevision: active.draftRevision,
          graph: submission.graph,
          name: submission.name,
        },
        method: 'PATCH',
      })
    );
  }

  async function publish(submission: { graph: WorkflowGraph; name: string }) {
    setError(undefined);
    const saved = await save(submission);
    const published = await requestWorkflow(
      `${collectionUrl}/${saved.id}/publish`,
      {
        body: { expectedRevision: saved.draftRevision },
        method: 'POST',
      }
    );
    replaceWorkflow(published);
  }

  async function runWorkflow() {
    if (!active?.publishedVersion) return;
    setRunning(true);
    setError(undefined);
    try {
      const response = await fetch(`${collectionUrl}/${active.id}/runs`, {
        body: JSON.stringify({ input: { source: 'manual' } }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      });
      const body = (await response.json()) as WorkflowRunView & {
        error?: string;
      };
      if (!response.ok)
        throw new Error(body.error ?? 'The run could not start.');
      setRuns((current) => [{ ...body, steps: [] }, ...current]);
      selectRun(body.id);
      await pollRun(active.id, body.id);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'The run could not start.'
      );
    } finally {
      setRunning(false);
    }
  }

  async function pollRun(workflowId: string, runId: string) {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      if (activeIdRef.current !== workflowId) return;
      const requestToken = runRequestTokenRef.current;
      const latest = await requestWorkflowRuns(
        `${collectionUrl}/${workflowId}/runs?limit=5`
      );
      if (
        activeIdRef.current !== workflowId ||
        requestToken !== runRequestTokenRef.current
      ) {
        return;
      }
      setRuns((current) => [
        ...latest.runs,
        ...current.filter(
          (run) => !latest.runs.some((candidate) => candidate.id === run.id)
        ),
      ]);
      setNextRunCursor((current) => current ?? latest.nextCursor);
      const run = latest.runs.find((candidate) => candidate.id === runId);
      if (
        !run ||
        run.status === 'succeeded' ||
        run.status === 'failed' ||
        run.status === 'cancelled'
      ) {
        return;
      }
    }
  }

  async function loadMoreRuns() {
    if (!activeId || !nextRunCursor) return;
    const workflowId = activeId;
    const requestToken = runRequestTokenRef.current;
    setLoadingMoreRuns(true);
    setError(undefined);
    try {
      const query = new URLSearchParams({
        cursor: nextRunCursor,
        limit: '5',
      });
      const page = await requestWorkflowRuns(
        `${collectionUrl}/${workflowId}/runs?${query}`
      );
      if (
        activeIdRef.current !== workflowId ||
        requestToken !== runRequestTokenRef.current
      ) {
        return;
      }
      setRuns((current) => [
        ...current,
        ...page.runs.filter(
          (run) => !current.some((candidate) => candidate.id === run.id)
        ),
      ]);
      setNextRunCursor(page.nextCursor);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'More run history could not load.'
      );
    } finally {
      setLoadingMoreRuns(false);
    }
  }

  return (
    <section className="workflow-workspace">
      <nav aria-label="Workflows" className="workflow-list">
        <div className="workflow-list-heading">
          <div>
            <p className="eyebrow">WORKFLOWS</p>
            <h2>Automations</h2>
          </div>
          <button
            onClick={() => {
              selectWorkflow(undefined);
              setError(undefined);
              setRuns([]);
              setNextRunCursor(null);
              selectRun(undefined);
            }}
            type="button"
          >
            New workflow
          </button>
        </div>
        <div className="workflow-list-items">
          {workflows.length === 0 ? (
            <p>No workflows yet. Start with a table trigger.</p>
          ) : null}
          {workflows.map((workflow) => (
            <button
              className={workflow.id === activeId ? 'active' : ''}
              key={workflow.id}
              onClick={() => {
                if (workflow.id !== activeId) {
                  setRuns([]);
                  setNextRunCursor(null);
                  selectRun(undefined);
                }
                selectWorkflow(workflow.id);
              }}
              type="button"
            >
              <strong>{workflow.name}</strong>
              <span>
                {workflow.state} · draft {workflow.draftRevision}
                {workflow.publishedVersion
                  ? ` · published ${workflow.publishedVersion}`
                  : ''}
              </span>
            </button>
          ))}
        </div>
        <div className="workflow-context">
          <span>
            {availableTables.length} table
            {availableTables.length === 1 ? '' : 's'} available
          </span>
          <button
            disabled={!active?.publishedVersion || running}
            onClick={() => void runWorkflow()}
            type="button"
          >
            {running ? 'Queuing…' : 'Run published version'}
          </button>
        </div>
        <div className="workflow-runs" aria-live="polite">
          <strong>Recent runs</strong>
          {runs.length === 0 ? <span>No runs yet.</span> : null}
          {runs.map((run) => (
            <details key={run.id} open={run.status === 'running'}>
              <summary>
                <label className="workflow-run-selector">
                  <input
                    aria-label={workflowRunAccessibleLabel(run)}
                    checked={selectedRunId === run.id}
                    name="workflow-overlay-run"
                    onClick={() => selectRun(run.id)}
                    readOnly
                    type="radio"
                  />
                  Show on canvas
                </label>
                <span data-status={run.status}>{run.status}</span>
                <small>
                  v{run.workflowVersion} ·{' '}
                  <time dateTime={run.createdAt}>
                    {new Date(run.createdAt).toLocaleString()}
                  </time>
                </small>
              </summary>
              <ol>
                {run.steps.map((step) => (
                  <li key={step.stepId}>
                    <span>{step.kind}</span>
                    <small>
                      {step.status} · attempt {step.attempt}
                    </small>
                    {step.errorMessage ? <em>{step.errorMessage}</em> : null}
                  </li>
                ))}
              </ol>
              {run.errorMessage ? <p>{run.errorMessage}</p> : null}
            </details>
          ))}
          {nextRunCursor ? (
            <button
              disabled={loadingMoreRuns}
              onClick={() => void loadMoreRuns()}
              type="button"
            >
              {loadingMoreRuns ? 'Loading…' : 'Load more runs'}
            </button>
          ) : null}
        </div>
      </nav>

      <div className="workflow-editor-column">
        <WorkflowTemplateCard
          credentials={credentials}
          onInstalledAction={installTemplate}
          readiness={readiness}
          workspaceId={workspaceId}
        />
        <WorkflowEditor
          draftDigest={active?.draftDigest}
          initialGraph={active?.draftGraph ?? emptyGraph}
          initialName={active?.name ?? 'Untitled workflow'}
          key={active ? `${active.id}:${active.draftRevision}` : 'new'}
          onPublish={publish}
          onSave={async (submission) => {
            await save(submission);
          }}
          resources={{
            ...resources,
            columns: availableColumns,
            tables: availableTables,
          }}
          runOverlay={selectedRun}
          runSelectionRevision={runSelectionRevision}
          workflowId={active?.id}
          workflowVersion={active?.publishedVersion ?? undefined}
          workspaceId={workspaceId}
        />
        {error ? (
          <p className="grid-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}

async function requestWorkflow(
  url: string,
  input: { body: unknown; method: 'PATCH' | 'POST' }
): Promise<SqliteWorkflowSummary> {
  const response = await fetch(url, {
    body: JSON.stringify(input.body),
    headers: { 'content-type': 'application/json' },
    method: input.method,
  });
  const body = (await response.json()) as SqliteWorkflowSummary & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(body.error ?? 'The workflow request failed.');
  }
  return body;
}

async function requestWorkflowRuns(
  url: string,
  signal?: AbortSignal
): Promise<WorkflowRunPage> {
  const response = await fetch(url, {
    cache: 'no-store',
    ...(signal ? { signal } : {}),
  });
  const body = (await response.json()) as WorkflowRunPage | { error?: string };
  if (!response.ok) {
    throw new Error(
      ('error' in body ? body.error : undefined) ??
        'Run history could not load.'
    );
  }
  if (!('runs' in body) || !Array.isArray(body.runs)) {
    throw new Error('Run history could not load.');
  }
  return body;
}
