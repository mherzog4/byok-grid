'use client';

import type { GridSnapshot } from '@byok-table/db';
import {
  inspectWorkflowPublishability,
  simulateWorkflowGraph,
  workflowDraftGraphSchema,
  workflowGraphSchema,
  type EditableInputValueType,
  type WorkflowDraftGraph,
  type WorkflowGraph,
  type WorkflowNodeKind,
  type WorkflowSimulationFormulaColumn,
  type WorkflowSimulationOmittedTriggerReason,
} from '@byok-table/domain';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  type Connection,
  type NodeMouseHandler,
  type Viewport,
  useEdgesState,
  useNodesState,
} from '@xyflow/react';
import { useMemo, useState } from 'react';
import { WorkflowConnectionForm } from './workflow-connection-form';
import {
  canConnectWorkflowNodes,
  createWorkflowCanvasEdge,
  createWorkflowCanvasNode,
  decorateWorkflowCanvas,
  selectWorkflowCanvasOverlay,
  workflowCanvasToDraft,
  workflowDraftToCanvas,
  updateWorkflowSampleSelection,
  updateWorkflowSyntheticFixtureDrafts,
  validateWorkflowSyntheticFixtureDrafts,
  workflowGraphIdentity,
  workflowRunToCanvasOverlay,
  workflowSampleSelectionIdentity,
  workflowSimulationToCanvasOverlay,
  type WorkflowCanvasEdge,
  type WorkflowCanvasNode,
  type WorkflowCanvasNodeValue,
  type WorkflowRunOverlay,
  type WorkflowSyntheticFixtureDrafts,
} from './workflow-editor-model';
import { WorkflowEdgeView } from './workflow-edge';
import { WorkflowSyntheticFixtureEditor } from './workflow-synthetic-fixture-editor';
import { WorkflowNodeView } from './workflow-node';

const edgeTypes = { workflow: WorkflowEdgeView };
const nodeTypes = { workflow: WorkflowNodeView };

export interface WorkflowEditorResources {
  columns: ReadonlyArray<{
    id: string;
    kind: 'connector' | 'formula' | 'function' | 'input';
    name: string;
    tableId: string;
    valueType: GridSnapshot['columns'][number]['valueType'];
  }>;
  tables: ReadonlyArray<{ id: string; name: string }>;
  webhookDestinations: ReadonlyArray<{ id: string; name: string }>;
}

export interface WorkflowEditorSubmission {
  graph: WorkflowDraftGraph;
  name: string;
}

interface LoadedWorkflowSamples {
  formulaColumns: readonly WorkflowSimulationFormulaColumn[];
  graphIdentity: string;
  selectedRows: ReadonlySet<string>;
  triggers: Record<
    string,
    {
      provenance: {
        graphIdentity: string;
        searchQuery: string | null;
        tableId: string;
        triggerNodeId: string;
        viewId: string | null;
      };
      rows: GridSnapshot['rows'];
      status: 'budget_exhausted' | 'load_failed' | 'loaded';
    }
  >;
}

export function WorkflowEditor({
  draftDigest,
  initialGraph,
  initialName,
  onPublish,
  onSave,
  resources,
  runOverlay,
  runSelectionRevision,
  workflowId,
  workflowVersion,
  workspaceId,
}: {
  draftDigest: string | undefined;
  initialGraph: WorkflowDraftGraph;
  initialName: string;
  onPublish?: (submission: {
    graph: WorkflowGraph;
    name: string;
  }) => Promise<void> | void;
  onSave: (submission: WorkflowEditorSubmission) => Promise<void> | void;
  resources: WorkflowEditorResources;
  runOverlay: WorkflowRunOverlay | undefined;
  runSelectionRevision: number;
  workflowId: string | undefined;
  workflowVersion: number | undefined;
  workspaceId: string;
}) {
  const initial = useMemo(
    () => workflowDraftToCanvas(initialGraph),
    [initialGraph]
  );
  const [nodes, setNodes, onNodesChangeBase] =
    useNodesState<WorkflowCanvasNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<WorkflowCanvasEdge>(
    initial.edges
  );
  const [viewport, setViewport] = useState<Viewport>(initial.viewport);
  const [name, setName] = useState(initialName);
  const [selectedNodeId, setSelectedNodeId] = useState<string>();
  const [operation, setOperation] = useState<'publish' | 'save'>();
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [loadedSamples, setLoadedSamples] = useState<LoadedWorkflowSamples>();
  const [syntheticFixtureDrafts, setSyntheticFixtureDrafts] =
    useState<WorkflowSyntheticFixtureDrafts>({});
  const [syntheticFixtureLimitError, setSyntheticFixtureLimitError] =
    useState<string>();
  const [simulation, setSimulation] = useState<{
    graphKey: string;
    overlay: ReturnType<typeof workflowSimulationToCanvasOverlay>;
    sampleKey: string;
    selectionRevision: number;
  }>();
  const [message, setMessage] = useState<{
    kind: 'error' | 'success';
    text: string;
  }>();
  const selectedNode = nodes.find((node) => node.id === selectedNodeId);
  const draft = useMemo(() => {
    try {
      return workflowCanvasToDraft(nodes, edges, viewport);
    } catch {
      return undefined;
    }
  }, [edges, nodes, viewport]);
  const draftIdentity = draft ? workflowGraphIdentity(draft) : undefined;
  const initialGraphIdentity = useMemo(
    () => workflowGraphIdentity(initialGraph),
    [initialGraph]
  );
  const diagnostics = useMemo(
    () => (draft ? inspectWorkflowPublishability(draft) : []),
    [draft]
  );
  const runDecoration = useMemo(
    () =>
      runOverlay &&
      draftDigest &&
      workflowId &&
      workflowVersion &&
      draftIdentity === initialGraphIdentity
        ? workflowRunToCanvasOverlay({ edges, nodes, viewport }, runOverlay, {
            graphDigest: draftDigest,
            workflowId,
            workflowVersion,
          })
        : undefined,
    [
      draftDigest,
      draftIdentity,
      edges,
      initialGraphIdentity,
      nodes,
      runOverlay,
      viewport,
      workflowId,
      workflowVersion,
    ]
  );
  const activeSamples =
    loadedSamples && loadedSamples.graphIdentity === draftIdentity
      ? loadedSamples
      : undefined;
  const syntheticFixtureValidation = useMemo(
    () => validateWorkflowSyntheticFixtureDrafts(syntheticFixtureDrafts),
    [syntheticFixtureDrafts]
  );
  const activeSampleKey = activeSamples
    ? workflowSampleSelectionIdentity(activeSamples, syntheticFixtureDrafts)
    : undefined;
  const activeSimulationOverlay =
    simulation &&
    simulation.graphKey === draftIdentity &&
    simulation.sampleKey === activeSampleKey
      ? simulation.overlay
      : undefined;
  const selectedCanvasOverlay = selectWorkflowCanvasOverlay({
    durableOverlay:
      runDecoration?.kind === 'overlay' ? runDecoration : undefined,
    selectionRevision: runSelectionRevision,
    simulation: activeSimulationOverlay
      ? {
          overlay: activeSimulationOverlay,
          selectionRevision: simulation?.selectionRevision ?? -1,
        }
      : undefined,
  });
  const simulationOverlayIsActive =
    activeSimulationOverlay !== undefined &&
    selectedCanvasOverlay === activeSimulationOverlay;
  const simulationMatchesRunSelection =
    simulation !== undefined &&
    simulation.selectionRevision === runSelectionRevision;
  const decorated = useMemo(
    () =>
      decorateWorkflowCanvas(
        { edges, nodes, viewport },
        diagnostics,
        selectedCanvasOverlay
      ),
    [diagnostics, edges, nodes, selectedCanvasOverlay, viewport]
  );
  const publishBlocked =
    !draft || diagnostics.some((diagnostic) => diagnostic.severity === 'error');
  const selectedSampleCount = activeSamples?.selectedRows.size ?? 0;
  const selectedFixtureRows = Object.entries(
    activeSamples?.triggers ?? {}
  ).flatMap(([triggerId, { rows }]) => {
    const triggerName =
      nodes.find((node) => node.id === triggerId)?.data.node.name ??
      'Table trigger';
    return rows.flatMap((row, index) =>
      activeSamples?.selectedRows.has(sampleRowKey(triggerId, row.id))
        ? [
            {
              id: row.id,
              label: `${triggerName} row ${index + 1} · ${row.id.slice(0, 8)}`,
            },
          ]
        : []
    );
  });
  const syntheticFixtureNodes = nodes.flatMap((node) => {
    const value = node.data.node;
    if (value.kind !== 'action.enrich_column') return [];
    const column = resources.columns.find(
      (candidate) => candidate.id === value.configuration.columnId
    );
    return [
      {
        columnName: column?.name ?? 'Configured output',
        id: node.id,
        name: value.name,
        valueType: syntheticFixtureValueType(column?.valueType),
      },
    ];
  });
  const hasSyntheticFixtureErrors =
    Object.keys(syntheticFixtureValidation.errors).length > 0;

  function onNodesChange(changes: Parameters<typeof onNodesChangeBase>[0]) {
    onNodesChangeBase(changes);
    const removedIds = new Set(
      changes
        .filter((change) => change.type === 'remove')
        .map((change) => change.id)
    );
    if (removedIds.size > 0) {
      setEdges((current) =>
        current.filter(
          (edge) => !removedIds.has(edge.source) && !removedIds.has(edge.target)
        )
      );
      if (selectedNodeId && removedIds.has(selectedNodeId)) {
        setSelectedNodeId(undefined);
      }
    }
  }

  function connect(connection: Connection) {
    if (!canConnectWorkflowNodes(nodes, edges, connection)) {
      setMessage({
        kind: 'error',
        text: 'That connection would create a cycle, reuse an input, or join incompatible ports.',
      });
      return;
    }
    setMessage(undefined);
    setEdges((current) => [
      ...current,
      createWorkflowCanvasEdge(nodes, connection),
    ]);
  }

  function addNode(kind: WorkflowNodeKind) {
    const node = defaultNode(kind, resources);
    if (!node) {
      setMessage({
        kind: 'error',
        text: missingResourceMessage(kind),
      });
      return;
    }
    const created = createWorkflowCanvasNode(node, {
      x: 80 + (nodes.length % 4) * 260,
      y: 80 + Math.floor(nodes.length / 4) * 180,
    });
    setNodes((current) => [...current, created]);
    setSelectedNodeId(created.id);
    setMessage(undefined);
  }

  function updateSelectedNode(
    update: (
      node: WorkflowCanvasNode['data']['node']
    ) => WorkflowCanvasNode['data']['node']
  ) {
    if (!selectedNodeId) return;
    setNodes((current) =>
      current.map((node) =>
        node.id === selectedNodeId
          ? {
              ...node,
              data: { ...node.data, node: update(node.data.node) },
            }
          : node
      )
    );
  }

  async function loadSampleRows() {
    if (!draftIdentity) return;
    const triggers = nodes.filter(
      (node) => node.data.node.kind === 'trigger.table_rows'
    );
    setLoadingSamples(true);
    setMessage(undefined);
    try {
      const loaded: LoadedWorkflowSamples['triggers'] = {};
      const formulaColumns = new Map<string, WorkflowSimulationFormulaColumn>();
      const selectedRows = new Set<string>();
      let remaining = 20;
      let failedTriggerCount = 0;
      for (const trigger of triggers) {
        if (trigger.data.node.kind !== 'trigger.table_rows') continue;
        const configuration = trigger.data.node.configuration;
        const provenance = {
          graphIdentity: draftIdentity,
          searchQuery: configuration.searchQuery,
          tableId: configuration.tableId,
          triggerNodeId: trigger.id,
          viewId: configuration.viewId,
        };
        if (remaining === 0) {
          loaded[trigger.id] = {
            provenance,
            rows: [],
            status: 'budget_exhausted',
          };
          continue;
        }
        try {
          const query = new URLSearchParams({ limit: String(remaining) });
          if (configuration.viewId) query.set('view', configuration.viewId);
          if (configuration.searchQuery) {
            query.set('search', configuration.searchQuery);
          }
          const response = await fetch(
            `/api/workspaces/${workspaceId}/tables/${configuration.tableId}?${query}`,
            { cache: 'no-store' }
          );
          if (!response.ok) throw new Error('Sample row request failed.');
          const snapshot = (await response.json()) as GridSnapshot;
          const rows = snapshot.rows.slice(0, remaining);
          for (const column of snapshot.columns) {
            if (
              column.kind === 'formula' &&
              column.formulaConfiguration &&
              column.valueType !== 'empty'
            ) {
              formulaColumns.set(column.id, {
                columnId: column.id,
                configuration: column.formulaConfiguration,
                tableId: snapshot.table.id,
                valueType: column.valueType,
              });
            }
          }
          loaded[trigger.id] = { provenance, rows, status: 'loaded' };
          for (const row of rows) {
            selectedRows.add(sampleRowKey(trigger.id, row.id));
          }
          remaining -= rows.length;
        } catch {
          failedTriggerCount += 1;
          loaded[trigger.id] = {
            provenance,
            rows: [],
            status: 'load_failed',
          };
        }
      }
      setLoadedSamples({
        formulaColumns: [...formulaColumns.values()],
        graphIdentity: draftIdentity,
        selectedRows: updateWorkflowSampleSelection(new Set(), {
          kind: 'select_all',
          rowKeys: [...selectedRows],
        }),
        triggers: loaded,
      });
      setSyntheticFixtureDrafts({});
      setSyntheticFixtureLimitError(undefined);
      setSimulation(undefined);
      if (failedTriggerCount > 0) {
        setMessage({
          kind: 'error',
          text: `Sample rows could not load for ${failedTriggerCount} trigger${failedTriggerCount === 1 ? '' : 's'}. Their simulation paths will remain indeterminate.`,
        });
      }
    } catch (cause) {
      setMessage({ kind: 'error', text: readableError(cause) });
    } finally {
      setLoadingSamples(false);
    }
  }

  function toggleSampleRow(triggerId: string, rowId: string) {
    const key = sampleRowKey(triggerId, rowId);
    const removing = activeSamples?.selectedRows.has(key) ?? false;
    setLoadedSamples((current) =>
      !current || current.graphIdentity !== draftIdentity
        ? current
        : {
            ...current,
            selectedRows: updateWorkflowSampleSelection(current.selectedRows, {
              kind: 'toggle',
              rowKey: key,
            }),
          }
    );
    if (removing) {
      setSyntheticFixtureDrafts((current) =>
        Object.fromEntries(
          Object.entries(current).filter(
            ([, fixture]) => fixture?.rowId !== rowId
          )
        )
      );
      setSyntheticFixtureLimitError(undefined);
    }
    setSimulation(undefined);
    setMessage((current) =>
      current?.kind === 'success' ? undefined : current
    );
  }

  function changeSyntheticFixture(
    nodeId: string,
    rowId: string,
    valueType: EditableInputValueType,
    fixtureDraft: string
  ) {
    const updated = updateWorkflowSyntheticFixtureDrafts(
      syntheticFixtureDrafts,
      {
        draft: fixtureDraft,
        kind: 'set',
        nodeId,
        rowId,
        valueType,
      }
    );
    setSyntheticFixtureDrafts(updated.drafts);
    setSyntheticFixtureLimitError(updated.error);
    setSimulation(undefined);
  }

  function clearSyntheticFixture(nodeId: string, rowId: string) {
    setSyntheticFixtureDrafts(
      (current) =>
        updateWorkflowSyntheticFixtureDrafts(current, {
          kind: 'clear',
          nodeId,
          rowId,
        }).drafts
    );
    setSyntheticFixtureLimitError(undefined);
    setSimulation(undefined);
  }

  function simulate() {
    if (!draft || !activeSamples || hasSyntheticFixtureErrors) return;
    try {
      const rowsByTriggerId = Object.fromEntries(
        Object.entries(activeSamples.triggers).map(
          ([triggerId, { provenance, rows }]) => [
            triggerId,
            rows
              .filter((row) =>
                activeSamples.selectedRows.has(sampleRowKey(triggerId, row.id))
              )
              .map((row) => ({
                cells: Object.fromEntries(
                  Object.entries(row.cells).map(([columnId, cell]) => [
                    columnId,
                    { status: cell.status, value: cell.value },
                  ])
                ),
                rowId: row.id,
                searchQuery: provenance.searchQuery,
                tableId: provenance.tableId,
                triggerNodeId: provenance.triggerNodeId,
                viewId: provenance.viewId,
              })),
          ]
        )
      );
      const omittedTriggerReasons: Record<
        string,
        WorkflowSimulationOmittedTriggerReason
      > = {};
      for (const [triggerId, { rows, status }] of Object.entries(
        activeSamples.triggers
      )) {
        if (status !== 'loaded') {
          omittedTriggerReasons[triggerId] = status;
          continue;
        }
        if (
          rows.length > 0 &&
          !rows.some((row) =>
            activeSamples.selectedRows.has(sampleRowKey(triggerId, row.id))
          )
        ) {
          omittedTriggerReasons[triggerId] = 'not_selected';
        }
      }
      const simulation = simulateWorkflowGraph({
        formulaColumns: activeSamples.formulaColumns,
        graph: draft,
        omittedTriggerReasons,
        rowsByTriggerId,
        syntheticNodeOutputs: syntheticFixtureValidation.outputs,
      });
      setSimulation({
        graphKey: workflowGraphIdentity(draft),
        overlay: workflowSimulationToCanvasOverlay(simulation, workspaceId),
        sampleKey: workflowSampleSelectionIdentity(
          activeSamples,
          syntheticFixtureDrafts
        ),
        selectionRevision: runSelectionRevision,
      });
      setMessage({ kind: 'success', text: 'Local simulation complete.' });
    } catch (cause) {
      setMessage({ kind: 'error', text: readableError(cause) });
    }
  }

  async function submit(kind: 'publish' | 'save') {
    setOperation(kind);
    setMessage(undefined);
    try {
      const draft = workflowCanvasToDraft(nodes, edges, viewport);
      const normalizedName = name.trim().normalize('NFKC');
      workflowDraftGraphSchema.parse(draft);
      if (kind === 'save') {
        await onSave({ graph: draft, name: normalizedName });
        setMessage({ kind: 'success', text: 'Draft saved.' });
      } else {
        const graph = workflowGraphSchema.parse(draft);
        await onPublish?.({ graph, name: normalizedName });
        setMessage({ kind: 'success', text: 'Workflow published.' });
      }
    } catch (cause) {
      setMessage({ kind: 'error', text: readableError(cause) });
    } finally {
      setOperation(undefined);
    }
  }

  const selectNode: NodeMouseHandler<WorkflowCanvasNode> = (_event, node) => {
    setSelectedNodeId(node.id);
  };

  return (
    <section
      aria-labelledby="workflow-editor-title"
      className="workflow-editor"
    >
      <header className="workflow-editor-heading">
        <div>
          <p className="eyebrow">VISUAL WORKFLOW</p>
          <h2 id="workflow-editor-title">Engineer the row journey</h2>
        </div>
        <label>
          <span>Workflow name</span>
          <input
            maxLength={80}
            onChange={(event) => setName(event.currentTarget.value)}
            value={name}
          />
        </label>
        <div className="workflow-editor-actions">
          <button
            disabled={operation !== undefined}
            onClick={() => void submit('save')}
            type="button"
          >
            {operation === 'save' ? 'Saving…' : 'Save draft'}
          </button>
          <button
            className="primary-action"
            disabled={!onPublish || operation !== undefined || publishBlocked}
            onClick={() => void submit('publish')}
            type="button"
          >
            {operation === 'publish' ? 'Publishing…' : 'Publish'}
          </button>
        </div>
      </header>

      <section className="workflow-simulation" aria-label="Local simulation">
        <div>
          <strong>Local simulation</strong>
          <span>
            Read-only sample rows. Providers, webhooks, and database writes are
            not called.
          </span>
        </div>
        <button
          disabled={loadingSamples}
          onClick={() => void loadSampleRows()}
          type="button"
        >
          {loadingSamples ? 'Loading…' : 'Load sample rows'}
        </button>
        <button
          disabled={!activeSamples || hasSyntheticFixtureErrors}
          onClick={simulate}
          type="button"
        >
          Simulate {selectedSampleCount} selected
        </button>
        {simulationMatchesRunSelection ? (
          <button onClick={() => setSimulation(undefined)} type="button">
            Clear simulation
          </button>
        ) : null}
        {Object.entries(activeSamples?.triggers ?? {}).map(
          ([triggerId, { rows, status }]) => {
            const trigger = nodes.find((node) => node.id === triggerId);
            return (
              <fieldset key={triggerId}>
                <legend>{trigger?.data.node.name ?? 'Table trigger'}</legend>
                {status === 'budget_exhausted' ? (
                  <span>Pending: the 20-row sample budget was exhausted.</span>
                ) : status === 'load_failed' ? (
                  <span>Pending: sample rows could not load.</span>
                ) : rows.length === 0 ? (
                  <span>No sample rows.</span>
                ) : null}
                {rows.map((row, index) => (
                  <label key={row.id}>
                    <input
                      checked={activeSamples?.selectedRows.has(
                        sampleRowKey(triggerId, row.id)
                      )}
                      onChange={() => toggleSampleRow(triggerId, row.id)}
                      type="checkbox"
                    />
                    Row {index + 1} · {row.id.slice(0, 8)}
                  </label>
                ))}
              </fieldset>
            );
          }
        )}
        <WorkflowSyntheticFixtureEditor
          drafts={syntheticFixtureDrafts}
          errors={syntheticFixtureValidation.errors}
          nodes={syntheticFixtureNodes}
          onChange={changeSyntheticFixture}
          onClear={clearSyntheticFixture}
          rows={selectedFixtureRows}
        />
        {syntheticFixtureLimitError ? (
          <p className="grid-error" role="alert">
            {syntheticFixtureLimitError}
          </p>
        ) : null}
      </section>

      <div className="workflow-editor-shell">
        <aside className="workflow-palette" aria-label="Workflow node palette">
          <p>ADD NODE</p>
          {paletteItems.map((item) => (
            <button
              key={item.kind}
              onClick={() => addNode(item.kind)}
              type="button"
            >
              <span>{item.group}</span>
              {item.label}
            </button>
          ))}
        </aside>

        <div className="workflow-canvas">
          <ReactFlow<WorkflowCanvasNode, WorkflowCanvasEdge>
            defaultViewport={initial.viewport}
            edges={decorated.edges}
            edgeTypes={edgeTypes}
            fitView={nodes.length > 0 && initial.nodes.length === 0}
            maxZoom={2}
            minZoom={0.2}
            nodeTypes={nodeTypes}
            nodes={decorated.nodes}
            onConnect={connect}
            onEdgesChange={onEdgesChange}
            onMoveEnd={(_event, nextViewport) => setViewport(nextViewport)}
            onNodeClick={selectNode}
            onNodesChange={onNodesChange}
            onPaneClick={() => setSelectedNodeId(undefined)}
          >
            <Background
              color="#2a302c"
              gap={22}
              variant={BackgroundVariant.Dots}
            />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </div>

        <div className="workflow-editor-sidebar">
          <WorkflowConnectionForm
            edges={edges}
            nodes={nodes}
            onConnect={connect}
          />
          <WorkflowNodeInspector
            node={selectedNode}
            onChange={updateSelectedNode}
            resources={resources}
          />
        </div>
      </div>
      {diagnostics.length > 0 || message?.kind === 'error' ? (
        <div className="workflow-diagnostics grid-error" role="alert">
          {message?.kind === 'error' ? <p>{message.text}</p> : null}
          {diagnostics.length > 0 ? (
            <ul>
              {diagnostics.map((diagnostic, index) => (
                <li
                  key={`${diagnostic.code}:${diagnostic.nodeId ?? ''}:${diagnostic.edgeId ?? ''}:${diagnostic.outputHandle ?? ''}:${index}`}
                >
                  {diagnostic.severity}: {diagnostic.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {message?.kind === 'success' ? (
        <p className="grid-success" role="status">
          {message.text}
        </p>
      ) : null}
      {loadedSamples && !activeSamples ? (
        <p className="workflow-overlay-mismatch" role="status">
          The trigger or workflow changed. Load sample rows again.
        </p>
      ) : null}
      {simulation && !activeSimulationOverlay ? (
        <p className="workflow-overlay-mismatch" role="status">
          The graph changed after simulation. Run the simulation again.
        </p>
      ) : null}
      {runOverlay &&
      draftIdentity !== initialGraphIdentity &&
      !simulationOverlayIsActive ? (
        <p className="workflow-overlay-mismatch" role="status">
          Save the current draft before overlaying a durable run.
        </p>
      ) : null}
      {runDecoration?.kind === 'mismatch' && !simulationOverlayIsActive ? (
        <p className="workflow-overlay-mismatch" role="status">
          This run belongs to an older published graph and cannot be overlaid on
          the current draft.
        </p>
      ) : null}
      {!message && diagnostics.length === 0 ? (
        <p className="workflow-editor-hint">
          Connect the dot handles. Drafts may be incomplete; publishing requires
          every path to run from a table trigger to a destination.
        </p>
      ) : null}
    </section>
  );
}

function WorkflowNodeInspector({
  node,
  onChange,
  resources,
}: {
  node: WorkflowCanvasNode | undefined;
  onChange: (
    update: (
      node: WorkflowCanvasNode['data']['node']
    ) => WorkflowCanvasNode['data']['node']
  ) => void;
  resources: WorkflowEditorResources;
}) {
  if (!node) {
    return (
      <aside className="workflow-inspector">
        <p>NODE SETTINGS</p>
        <span>Select a node to configure it.</span>
      </aside>
    );
  }
  const value = node.data.node;
  return (
    <aside className="workflow-inspector">
      <p>NODE SETTINGS</p>
      <label>
        <span>Name</span>
        <input
          maxLength={80}
          onChange={(event) =>
            onChange((current) => ({
              ...current,
              name: event.currentTarget.value,
            }))
          }
          value={value.name}
        />
      </label>
      <NodeConfigurationEditor
        node={value}
        onChange={onChange}
        resources={resources}
      />
    </aside>
  );
}

function NodeConfigurationEditor({
  node,
  onChange,
  resources,
}: {
  node: WorkflowCanvasNode['data']['node'];
  onChange: (
    update: (
      node: WorkflowCanvasNode['data']['node']
    ) => WorkflowCanvasNode['data']['node']
  ) => void;
  resources: WorkflowEditorResources;
}) {
  if (node.kind === 'trigger.table_rows') {
    return (
      <>
        <ResourceSelect
          label="Source table"
          onChange={(tableId) =>
            onChange((current) =>
              current.kind === 'trigger.table_rows'
                ? {
                    ...current,
                    configuration: { ...current.configuration, tableId },
                  }
                : current
            )
          }
          options={resources.tables}
          value={node.configuration.tableId}
        />
        <label>
          <span>Search query (optional)</span>
          <input
            onChange={(event) => {
              const searchQuery = event.currentTarget.value || null;
              onChange((current) =>
                current.kind === 'trigger.table_rows'
                  ? {
                      ...current,
                      configuration: {
                        ...current.configuration,
                        searchQuery,
                      },
                    }
                  : current
              );
            }}
            value={node.configuration.searchQuery ?? ''}
          />
        </label>
      </>
    );
  }
  if (node.kind === 'action.enrich_column') {
    return (
      <>
        <ResourceSelect
          label="Enrichment column"
          onChange={(columnId) =>
            onChange((current) =>
              current.kind === 'action.enrich_column'
                ? {
                    ...current,
                    configuration: { ...current.configuration, columnId },
                  }
                : current
            )
          }
          options={resources.columns.filter(
            (column) => column.kind === 'connector'
          )}
          value={node.configuration.columnId}
        />
        <label>
          <span>Rows to run</span>
          <select
            onChange={(event) => {
              const mode = event.currentTarget.value as 'all' | 'pending';
              onChange((current) =>
                current.kind === 'action.enrich_column'
                  ? {
                      ...current,
                      configuration: { ...current.configuration, mode },
                    }
                  : current
              );
            }}
            value={node.configuration.mode}
          >
            <option value="pending">Pending only</option>
            <option value="all">All selected rows</option>
          </select>
        </label>
      </>
    );
  }
  if (node.kind === 'destination.send_webhook') {
    return (
      <ResourceSelect
        label="Webhook destination"
        onChange={(destinationId) =>
          onChange((current) =>
            current.kind === 'destination.send_webhook'
              ? { ...current, configuration: { destinationId } }
              : current
          )
        }
        options={resources.webhookDestinations}
        value={node.configuration.destinationId}
      />
    );
  }
  if (node.kind === 'destination.write_table') {
    return (
      <ResourceSelect
        label="Target table"
        onChange={(tableId) =>
          onChange((current) =>
            current.kind === 'destination.write_table'
              ? {
                  ...current,
                  configuration: { ...current.configuration, tableId },
                }
              : current
          )
        }
        options={resources.tables}
        value={node.configuration.tableId}
      />
    );
  }
  return (
    <p className="workflow-inspector-note">
      Empty filters match every row. Rule editing uses the same typed filter
      tree as saved table views.
    </p>
  );
}

function ResourceSelect({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ id: string; name: string }>;
  value: string;
}) {
  return (
    <label>
      <span>{label}</span>
      <select
        onChange={(event) => onChange(event.currentTarget.value)}
        value={value}
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function defaultNode(
  kind: WorkflowNodeKind,
  resources: WorkflowEditorResources
): WorkflowCanvasNodeValue | null {
  const table = resources.tables[0];
  const column = resources.columns.find(
    (candidate) => candidate.kind === 'connector'
  );
  const webhook = resources.webhookDestinations[0];
  if (kind === 'trigger.table_rows') {
    return table
      ? {
          configuration: { searchQuery: null, tableId: table.id, viewId: null },
          kind,
          name: 'Table rows',
        }
      : null;
  }
  if (kind === 'action.enrich_column') {
    return column
      ? {
          configuration: { columnId: column.id, mode: 'pending' },
          kind,
          name: 'Enrich column',
        }
      : null;
  }
  if (kind === 'logic.filter') {
    return {
      configuration: { filterTree: { children: [], combinator: 'and' } },
      kind,
      name: 'Filter rows',
    };
  }
  if (kind === 'destination.send_webhook') {
    return webhook
      ? {
          configuration: { destinationId: webhook.id },
          kind,
          name: 'Send webhook',
        }
      : null;
  }
  return table && column
    ? {
        configuration: {
          columnMappings: [
            { sourceColumnId: column.id, targetColumnId: column.id },
          ],
          tableId: table.id,
        },
        kind,
        name: 'Write table',
      }
    : null;
}

function missingResourceMessage(kind: WorkflowNodeKind): string {
  if (kind === 'trigger.table_rows')
    return 'Create a table before adding a trigger.';
  if (kind === 'action.enrich_column')
    return 'Create an enrichment column first.';
  if (kind === 'destination.send_webhook')
    return 'Create a webhook destination first.';
  if (kind === 'destination.write_table')
    return 'A table and column are required.';
  return 'The node cannot be added yet.';
}

function sampleRowKey(triggerId: string, rowId: string): string {
  return `${triggerId}:${rowId}`;
}

function syntheticFixtureValueType(
  valueType: GridSnapshot['columns'][number]['valueType'] | undefined
): EditableInputValueType {
  return valueType && valueType !== 'empty' ? valueType : 'json';
}

function readableError(cause: unknown): string {
  if (
    cause &&
    typeof cause === 'object' &&
    'issues' in cause &&
    Array.isArray(cause.issues) &&
    typeof cause.issues[0]?.message === 'string'
  ) {
    return cause.issues[0].message;
  }
  return cause instanceof Error
    ? cause.message
    : 'The workflow could not be saved.';
}

const paletteItems: ReadonlyArray<{
  group: string;
  kind: WorkflowNodeKind;
  label: string;
}> = [
  { group: 'Trigger', kind: 'trigger.table_rows', label: 'Table rows' },
  { group: 'Action', kind: 'action.enrich_column', label: 'Enrich column' },
  { group: 'Logic', kind: 'logic.filter', label: 'Filter rows' },
  {
    group: 'Destination',
    kind: 'destination.send_webhook',
    label: 'Send webhook',
  },
  {
    group: 'Destination',
    kind: 'destination.write_table',
    label: 'Write table',
  },
];
