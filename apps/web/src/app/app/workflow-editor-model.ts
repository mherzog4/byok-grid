import {
  MAXIMUM_WORKFLOW_SIMULATION_FIXTURES,
  parseWorkflowSimulationFixtureDraft,
  workflowDraftGraphSchema,
  workflowNodePorts,
  type EditableInputValueType,
  type WorkflowDraftGraph,
  type WorkflowEdge,
  type WorkflowNode,
  type WorkflowPublishDiagnostic,
  type WorkflowRowReference,
  type WorkflowSimulation,
  type WorkflowSimulationNodeOutputs,
  type WorkflowSimulationRouteReason,
} from '@byok-table/domain';
import type {
  Connection,
  Edge,
  Node,
  Viewport,
  XYPosition,
} from '@xyflow/react';

export type WorkflowCanvasNodeValue = WorkflowNode extends infer NodeType
  ? NodeType extends WorkflowNode
    ? Omit<NodeType, 'id' | 'position'>
    : never
  : never;

/** A bounded link from a workflow result to its source grid row. */
export interface WorkflowCanvasRowLink {
  href: string;
  label: string;
}

/** Saved grid context that selected workflow rows. */
export interface WorkflowGridContext {
  searchQuery: string | null;
  tableId: string;
  triggerNodeId: string;
  viewId: string | null;
}

export interface WorkflowSampleSelection {
  selectedRows: ReadonlySet<string>;
  triggers: Readonly<
    Record<
      string,
      {
        provenance: WorkflowGridContext & { graphIdentity: string };
        rows: readonly { id: string }[];
        status: 'budget_exhausted' | 'load_failed' | 'loaded';
      }
    >
  >;
}

export type WorkflowSampleSelectionChange =
  | { kind: 'add'; rowKey: string }
  | { kind: 'remove'; rowKey: string }
  | { kind: 'select_all'; rowKeys: readonly string[] }
  | { kind: 'toggle'; rowKey: string };

/** One transient synthetic enrichment output as entered by the user. */
export interface WorkflowSyntheticFixtureDraft {
  draft: string;
  nodeId: string;
  rowId: string;
  valueType: EditableInputValueType;
}

/** Transient synthetic enrichment drafts keyed by node and row. */
export type WorkflowSyntheticFixtureDrafts = Readonly<
  Record<string, WorkflowSyntheticFixtureDraft | undefined>
>;

/** An edit to transient synthetic enrichment output. */
export type WorkflowSyntheticFixtureChange =
  | { kind: 'clear'; nodeId: string; rowId: string }
  | (WorkflowSyntheticFixtureDraft & { kind: 'set' });

export type WorkflowCanvasRouteReason =
  WorkflowSimulationRouteReason | 'pending';

/** Transient status shown on a workflow node. */
export interface WorkflowCanvasStepOverlay {
  attempt: number;
  errorMessage?: string;
  note?: string;
  rowCount: number | null;
  status: string;
}

/** Transient status shown on a workflow route. */
export interface WorkflowCanvasRouteOverlay extends WorkflowCanvasStepOverlay {
  active: boolean;
  completeRowsLink?: WorkflowCanvasRowLink;
  reason: WorkflowCanvasRouteReason;
  rowLinks: readonly WorkflowCanvasRowLink[];
}

/** React Flow-only node data that is never persisted. */
export type WorkflowCanvasNodeData = Record<string, unknown> & {
  diagnostics: readonly WorkflowPublishDiagnostic[];
  node: WorkflowCanvasNodeValue;
  overlay: WorkflowCanvasStepOverlay | undefined;
};

/** React Flow-only edge data that is never persisted. */
export type WorkflowCanvasEdgeData = Record<string, unknown> & {
  accessibleDescription: string;
  branchLabel: string;
  branchTone: 'negative' | 'neutral' | 'positive';
  diagnostics: readonly WorkflowPublishDiagnostic[];
  overlay: WorkflowCanvasRouteOverlay | undefined;
};

export type WorkflowCanvasNode = Node<WorkflowCanvasNodeData, 'workflow'>;
export type WorkflowCanvasEdge = Edge<WorkflowCanvasEdgeData, 'workflow'>;

/** Portable workflow run projection used by the editor overlay adapter. */
export interface WorkflowRunOverlay {
  errorCode: string | null;
  errorMessage: string | null;
  graphDigest: string;
  id: string;
  status: string;
  steps: Array<{
    attempt: number;
    errorCode: string | null;
    errorMessage: string | null;
    destinationRowCount: number | null;
    kind: string;
    outputSummary: Array<{
      handle: string;
      rowCount: number;
      gridContext: WorkflowGridContext | null;
      sampleRows: WorkflowRowReference[];
      truncated: boolean;
    }>;
    status: string;
    stepId: string;
  }>;
  workflowId: string;
  workflowVersion: number;
  workspaceId: string;
}

/** Durable graph identity required before a run can decorate a canvas. */
export interface WorkflowRunOverlayBinding {
  graphDigest: string;
  workflowId: string;
  workflowVersion: number;
}

/** The transient React Flow representation of a portable workflow graph. */
export interface WorkflowCanvasModel {
  edges: WorkflowCanvasEdge[];
  nodes: WorkflowCanvasNode[];
  viewport: Viewport;
}

/** Transient execution data that can decorate the workflow canvas. */
export interface WorkflowCanvasOverlay {
  routes: Readonly<Record<string, WorkflowCanvasRouteOverlay>>;
  steps: Readonly<Record<string, WorkflowCanvasStepOverlay>>;
}

/** Converts a portable draft graph to undecorated React Flow state. */
export function workflowDraftToCanvas(
  graphInput: unknown
): WorkflowCanvasModel {
  const graph = workflowDraftGraphSchema.parse(graphInput);
  const nodes = graph.nodes.map(({ id, position, ...node }) => ({
    data: { diagnostics: [], node, overlay: undefined },
    id,
    position,
    type: 'workflow' as const,
  }));
  return {
    edges: graph.edges.map((edge) =>
      createWorkflowCanvasEdge(
        nodes,
        {
          source: edge.sourceNodeId,
          sourceHandle: edge.sourceHandle,
          target: edge.targetNodeId,
          targetHandle: edge.targetHandle,
        },
        edge.id
      )
    ),
    nodes,
    viewport: graph.viewport,
  };
}

/** Serializes only portable workflow data from React Flow state. */
export function workflowCanvasToDraft(
  nodes: readonly WorkflowCanvasNode[],
  edges: readonly WorkflowCanvasEdge[],
  viewport: Viewport
): WorkflowDraftGraph {
  return workflowDraftGraphSchema.parse({
    edges: edges.map(canvasEdgeToWorkflowEdge),
    nodes: nodes.map((node) => ({
      ...node.data.node,
      id: node.id,
      position: node.position,
    })),
    schemaVersion: 1,
    viewport,
  });
}

/** Tests whether a new connection keeps the portable draft structurally valid. */
export function canConnectWorkflowNodes(
  nodes: readonly WorkflowCanvasNode[],
  edges: readonly WorkflowCanvasEdge[],
  connection: Connection
): boolean {
  if (
    !connection.source ||
    !connection.target ||
    !connection.sourceHandle ||
    !connection.targetHandle
  ) {
    return false;
  }
  return workflowDraftGraphSchema.safeParse({
    edges: [
      ...edges.map(canvasEdgeToWorkflowEdge),
      {
        id: crypto.randomUUID(),
        sourceHandle: connection.sourceHandle,
        sourceNodeId: connection.source,
        targetHandle: connection.targetHandle,
        targetNodeId: connection.target,
      },
    ],
    nodes: nodes.map((node) => ({
      ...node.data.node,
      id: node.id,
      position: node.position,
    })),
    schemaVersion: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
  }).success;
}

/** Creates an undecorated React Flow node from portable node data. */
export function createWorkflowCanvasNode(
  node: WorkflowCanvasNodeValue,
  position: XYPosition,
  id = crypto.randomUUID()
): WorkflowCanvasNode {
  const draft = workflowDraftGraphSchema.parse({
    edges: [],
    nodes: [{ ...node, id, position }],
    schemaVersion: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
  });
  const created = draft.nodes[0]!;
  const { id: createdId, position: createdPosition, ...createdValue } = created;
  return {
    data: {
      diagnostics: [],
      node: createdValue as WorkflowCanvasNodeValue,
      overlay: undefined,
    },
    id: createdId,
    position: createdPosition,
    type: 'workflow',
  };
}

/** Creates a named, accessible React Flow edge from a portable connection. */
export function createWorkflowCanvasEdge(
  nodes: readonly WorkflowCanvasNode[],
  connection: Connection,
  id = crypto.randomUUID()
): WorkflowCanvasEdge {
  const source = nodes.find((node) => node.id === connection.source);
  const target = nodes.find((node) => node.id === connection.target);
  const port = source
    ? workflowNodePorts(source.data.node.kind).outputs.find(
        (candidate) => candidate.id === connection.sourceHandle
      )
    : undefined;
  const branchLabel = port?.label ?? connection.sourceHandle ?? 'Route';
  const accessibleDescription = `${source?.data.node.name ?? 'Workflow node'} ${branchLabel.toLowerCase()} branch to ${target?.data.node.name ?? 'workflow node'}.`;
  return {
    ariaLabel: accessibleDescription,
    data: {
      accessibleDescription,
      branchLabel,
      branchTone: port?.tone ?? 'neutral',
      diagnostics: [],
      overlay: undefined,
    },
    id,
    source: connection.source ?? '',
    sourceHandle: connection.sourceHandle,
    target: connection.target ?? '',
    targetHandle: connection.targetHandle,
    type: 'workflow',
  };
}

/** Selects the last explicit simulation or durable-run canvas choice. */
export function selectWorkflowCanvasOverlay({
  durableOverlay,
  selectionRevision,
  simulation,
}: {
  durableOverlay: WorkflowCanvasOverlay | undefined;
  selectionRevision: number;
  simulation:
    | {
        overlay: WorkflowCanvasOverlay;
        selectionRevision: number;
      }
    | undefined;
}): WorkflowCanvasOverlay | undefined {
  return simulation && simulation.selectionRevision === selectionRevision
    ? simulation.overlay
    : durableOverlay;
}

/** Keeps a selected run available when a response started before that selection. */
export function mergeWorkflowRunsAfterHistoryResponse<
  Run extends { readonly id: string },
>({
  currentRunId,
  currentRuns,
  currentSelectionRevision,
  pageRuns,
  requestSelectionRevision,
}: {
  currentRunId: string | undefined;
  currentRuns: readonly Run[];
  currentSelectionRevision: number;
  pageRuns: readonly Run[];
  requestSelectionRevision: number;
}): Run[] {
  if (currentSelectionRevision === requestSelectionRevision || !currentRunId) {
    return [...pageRuns];
  }
  const selectedRun = currentRuns.find((run) => run.id === currentRunId);
  return selectedRun && !pageRuns.some((run) => run.id === selectedRun.id)
    ? [...pageRuns, selectedRun]
    : [...pageRuns];
}

/** Applies run history without overriding a user selection made after request start. */
export function selectWorkflowRunAfterHistoryResponse({
  currentRunId,
  currentSelectionRevision,
  pageRunIds,
  requestSelectionRevision,
}: {
  currentRunId: string | undefined;
  currentSelectionRevision: number;
  pageRunIds: readonly string[];
  requestSelectionRevision: number;
}): string | undefined {
  if (currentSelectionRevision !== requestSelectionRevision) {
    return currentRunId;
  }
  return currentRunId && pageRunIds.includes(currentRunId)
    ? currentRunId
    : pageRunIds[0];
}

/** Applies diagnostics and transient execution data without changing portable graph data. */
export function decorateWorkflowCanvas(
  model: WorkflowCanvasModel,
  diagnostics: readonly WorkflowPublishDiagnostic[],
  overlay?: WorkflowCanvasOverlay
): WorkflowCanvasModel {
  const nodesById = new Map(model.nodes.map((node) => [node.id, node]));
  return {
    ...model,
    nodes: model.nodes.map((node) => ({
      ...node,
      data: {
        ...node.data,
        diagnostics: diagnostics.filter(
          (diagnostic) => diagnostic.nodeId === node.id
        ),
        overlay: overlay?.steps[node.id],
      },
    })),
    edges: model.edges.map((edge) => {
      if (!edge.data) {
        throw new Error(
          'A workflow canvas edge is missing its transient data.'
        );
      }
      const edgeDiagnostics = diagnostics.filter(
        (diagnostic) =>
          diagnostic.edgeId === edge.id ||
          (diagnostic.nodeId === edge.source &&
            diagnostic.outputHandle === edge.sourceHandle)
      );
      const routeOverlay = overlay?.routes[edge.id];
      const sourceName =
        nodesById.get(edge.source)?.data.node.name ?? 'Workflow node';
      const targetName =
        nodesById.get(edge.target)?.data.node.name ?? 'workflow node';
      const statusText = routeOverlay
        ? ` ${workflowRowCountText(routeOverlay.rowCount)}. ${routeOverlay.status}. ${routeOverlay.note ?? workflowRouteReasonText(routeOverlay.reason)} Attempt ${routeOverlay.attempt}.`
        : '';
      const accessibleDescription = `${sourceName} ${edge.data.branchLabel.toLowerCase()} branch to ${targetName}.${statusText}`;
      return {
        ...edge,
        ariaLabel: accessibleDescription,
        data: {
          ...edge.data,
          accessibleDescription,
          diagnostics: edgeDiagnostics,
          overlay: routeOverlay,
        },
      };
    }),
  };
}

/** Adapts a pure simulation result to transient canvas overlays. */
export function workflowSimulationToCanvasOverlay(
  simulation: WorkflowSimulation,
  workspaceId: string
): {
  routes: Record<string, WorkflowCanvasRouteOverlay>;
  steps: Record<string, WorkflowCanvasStepOverlay>;
} {
  return {
    routes: Object.fromEntries(
      Object.entries(simulation.routes).map(([edgeId, route]) => {
        const firstRow = route.rows[0];
        const completeRowsLink =
          route.rows.length > 5 && firstRow !== undefined
            ? {
                href: workflowGridHref(workspaceId, firstRow),
                label: 'Open all relevant rows',
              }
            : undefined;
        return [
          edgeId,
          {
            active: route.active,
            attempt:
              route.reason === 'selected' || route.reason === 'no_match'
                ? 1
                : 0,
            ...(completeRowsLink ? { completeRowsLink } : {}),
            ...(route.note ? { note: route.note } : {}),
            reason: route.reason,
            rowCount: route.rowCount,
            rowLinks: route.rows.slice(0, 5).map((row, index) => ({
              href: workflowRowHref(workspaceId, row, row),
              label: `Open row ${index + 1}`,
            })),
            status: workflowSimulationRouteStatus(route.reason),
          },
        ];
      })
    ),
    steps: Object.fromEntries(
      Object.entries(simulation.steps).map(([stepId, step]) => [
        stepId,
        {
          attempt: step.attempt,
          ...(step.note ? { note: step.note } : {}),
          rowCount: step.rowCount,
          status: step.status,
        },
      ])
    ),
  };
}

/** Adapts one durable run to overlays when it belongs to the active workflow version. */
export function workflowRunToCanvasOverlay(
  model: WorkflowCanvasModel,
  run: WorkflowRunOverlay,
  binding: WorkflowRunOverlayBinding
):
  | { kind: 'mismatch' }
  | {
      kind: 'overlay';
      routes: Record<string, WorkflowCanvasRouteOverlay>;
      steps: Record<string, WorkflowCanvasStepOverlay>;
    } {
  if (
    run.graphDigest !== binding.graphDigest ||
    run.workflowId !== binding.workflowId ||
    run.workflowVersion !== binding.workflowVersion
  ) {
    return { kind: 'mismatch' };
  }

  const runSteps = new Map(run.steps.map((step) => [step.stepId, step]));
  const routes = Object.fromEntries(
    model.edges.map((edge) => {
      const sourceStep = runSteps.get(edge.source);
      const handle = sourceStep?.outputSummary.find(
        (summary) => summary.handle === edge.sourceHandle
      );
      const outputUnknown = sourceStep?.status === 'succeeded' && !handle;
      const rowCount = outputUnknown ? null : (handle?.rowCount ?? 0);
      const reason = durableRouteReason(sourceStep?.status, rowCount);
      return [
        edge.id,
        {
          active: reason === 'selected',
          attempt: sourceStep?.attempt ?? 0,
          ...(handle?.truncated && handle.gridContext
            ? {
                completeRowsLink: {
                  href: workflowGridHref(run.workspaceId, handle.gridContext),
                  label: 'Open all relevant rows',
                },
              }
            : {}),
          ...(sourceStep?.errorMessage
            ? { errorMessage: shortCanvasError(sourceStep.errorMessage) }
            : {}),
          ...(outputUnknown
            ? { note: 'Durable output summary is unavailable.' }
            : {}),
          reason,
          rowCount,
          rowLinks: (handle?.sampleRows ?? []).map((row, index) => ({
            href: workflowRowHref(
              run.workspaceId,
              row,
              handle?.gridContext ?? undefined
            ),
            label: `Open row ${index + 1}`,
          })),
          status: durableRouteStatus(reason, sourceStep?.status),
        },
      ];
    })
  );
  const inboundCount = new Map<string, number | null>();
  for (const edge of model.edges) {
    const route = routes[edge.id];
    inboundCount.set(edge.target, route ? route.rowCount : 0);
  }
  const steps = Object.fromEntries(
    model.nodes.map((node) => {
      const step = runSteps.get(node.id);
      const expectedOutputHandles = workflowNodePorts(
        node.data.node.kind
      ).outputs.map((port) => port.id);
      const outputUnknown =
        step?.status === 'succeeded' &&
        expectedOutputHandles.some(
          (handle) =>
            !step.outputSummary.some((summary) => summary.handle === handle)
        );
      const handleCount = outputUnknown
        ? null
        : (step?.outputSummary.reduce(
            (total, handle) => total + handle.rowCount,
            0
          ) ??
          step?.destinationRowCount ??
          0);
      const inboundRowCount = inboundCount.get(node.id);
      let rowCount = handleCount;
      if (node.data.node.kind.startsWith('destination.')) {
        rowCount = inboundRowCount === undefined ? 0 : inboundRowCount;
      }
      const status =
        rowCount === null && step?.status === 'succeeded'
          ? 'unknown'
          : (step?.status ?? 'blocked');
      return [
        node.id,
        {
          attempt: step?.attempt ?? 0,
          ...(step?.errorMessage
            ? { errorMessage: shortCanvasError(step.errorMessage) }
            : {}),
          ...(status === 'unknown'
            ? { note: 'Durable output summary is unavailable.' }
            : {}),
          rowCount,
          status,
        },
      ];
    })
  );
  return { kind: 'overlay', routes, steps };
}

/** Builds a screen-reader label for a workflow port handle. */
export function workflowPortAriaLabel(
  nodeName: string,
  portLabel: string,
  direction: 'input' | 'output'
): string {
  return `${nodeName} ${portLabel.toLowerCase()} ${direction}`;
}

/** Builds an execution-semantic graph identity that ignores canvas layout. */
/** Merges current picker props with installed resources, keeping current props authoritative. */
export function mergeWorkflowPickerResources<
  T extends Readonly<{ id: string }>,
>(current: readonly T[], installed: readonly T[]): T[] {
  const seen = new Set<string>();
  return [...current, ...installed].filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function workflowGraphIdentity(graph: WorkflowDraftGraph): string {
  return JSON.stringify({
    edges: graph.edges,
    nodes: graph.nodes.map((node) => ({
      configuration: node.configuration,
      id: node.id,
      kind: node.kind,
      name: node.name,
    })),
    schemaVersion: graph.schemaVersion,
  });
}

/** Builds the stable grid URL for a bounded workflow row reference. */
export function workflowRowHref(
  workspaceId: string,
  row: WorkflowRowReference,
  context?: Pick<WorkflowGridContext, 'searchQuery' | 'viewId'>
): string {
  const query = workflowGridQuery(workspaceId, {
    searchQuery: context?.searchQuery ?? null,
    tableId: row.tableId,
    viewId: context?.viewId ?? null,
  });
  query.set('row', row.rowId);
  return `/app?${query}`;
}

/** Builds the stable grid URL for all rows in one workflow grid context. */
export function workflowGridHref(
  workspaceId: string,
  context: Pick<WorkflowGridContext, 'searchQuery' | 'tableId' | 'viewId'>
): string {
  return `/app?${workflowGridQuery(workspaceId, context)}`;
}

/** Builds a unique accessible label for one durable run selector. */
export function workflowRunAccessibleLabel(run: {
  createdAt: string;
  id: string;
  status: string;
  workflowVersion: number;
}): string {
  return `Show run v${run.workflowVersion}, ${run.status}, ${new Date(run.createdAt).toISOString()}, ${run.id.slice(0, 8)} on canvas`;
}

export function updateWorkflowSampleSelection(
  current: ReadonlySet<string>,
  change: WorkflowSampleSelectionChange
): ReadonlySet<string> {
  if (change.kind === 'select_all') return new Set(change.rowKeys.slice(0, 20));
  const selectedRows = new Set(current);
  if (change.kind === 'remove') selectedRows.delete(change.rowKey);
  else if (change.kind === 'toggle' && selectedRows.has(change.rowKey)) {
    selectedRows.delete(change.rowKey);
  } else if (selectedRows.size < 20) {
    selectedRows.add(change.rowKey);
  }
  return selectedRows;
}

/** Applies one bounded synthetic fixture edit to transient editor state. */
export function updateWorkflowSyntheticFixtureDrafts(
  current: WorkflowSyntheticFixtureDrafts,
  change: WorkflowSyntheticFixtureChange
): { drafts: WorkflowSyntheticFixtureDrafts; error?: string } {
  const key = workflowSyntheticFixtureKey(change.nodeId, change.rowId);
  if (change.kind === 'clear') {
    const drafts = { ...current };
    delete drafts[key];
    return { drafts };
  }
  if (
    current[key] === undefined &&
    Object.values(current).filter((fixture) => fixture !== undefined).length >=
      MAXIMUM_WORKFLOW_SIMULATION_FIXTURES
  ) {
    return {
      drafts: current,
      error: `A local simulation can include at most ${MAXIMUM_WORKFLOW_SIMULATION_FIXTURES} synthetic outputs.`,
    };
  }
  return {
    drafts: {
      ...current,
      [key]: {
        draft: change.draft,
        nodeId: change.nodeId,
        rowId: change.rowId,
        valueType: change.valueType,
      },
    },
  };
}

/** Parses transient fixture drafts into typed simulator input and field errors. */
export function validateWorkflowSyntheticFixtureDrafts(
  drafts: WorkflowSyntheticFixtureDrafts
): {
  errors: Readonly<Record<string, string>>;
  outputs: WorkflowSimulationNodeOutputs;
} {
  const errors: Record<string, string> = {};
  const outputs: Record<
    string,
    Record<string, ReturnType<typeof parseWorkflowSimulationFixtureDraft>>
  > = {};
  for (const [key, fixture] of Object.entries(drafts)) {
    if (!fixture) continue;
    try {
      const nodeOutputs = outputs[fixture.nodeId] ?? {};
      nodeOutputs[fixture.rowId] = parseWorkflowSimulationFixtureDraft(
        fixture.valueType,
        fixture.draft
      );
      outputs[fixture.nodeId] = nodeOutputs;
    } catch (cause) {
      errors[key] =
        cause instanceof Error
          ? cause.message
          : 'Enter a valid synthetic output.';
    }
  }
  return { errors, outputs };
}

/** Builds a stable key for one node-and-row synthetic output. */
export function workflowSyntheticFixtureKey(
  nodeId: string,
  rowId: string
): string {
  return `${nodeId}:${rowId}`;
}

export function workflowSampleSelectionIdentity(
  selection: WorkflowSampleSelection,
  fixtureDrafts: WorkflowSyntheticFixtureDrafts = {}
): string {
  return JSON.stringify({
    fixtureDrafts: Object.entries(fixtureDrafts)
      .filter((entry): entry is [string, WorkflowSyntheticFixtureDraft] =>
        Boolean(entry[1])
      )
      .sort(([left], [right]) => left.localeCompare(right)),
    selectedRows: [...selection.selectedRows].sort(),
    triggers: Object.entries(selection.triggers)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([triggerId, trigger]) => [
        triggerId,
        trigger.provenance,
        trigger.status,
      ]),
  });
}

function workflowGridQuery(
  workspaceId: string,
  context: Pick<WorkflowGridContext, 'searchQuery' | 'tableId' | 'viewId'>
): URLSearchParams {
  const query = new URLSearchParams({
    table: context.tableId,
    workspace: workspaceId,
  });
  if (context.viewId) query.set('view', context.viewId);
  if (context.searchQuery) query.set('search', context.searchQuery);
  return query;
}

function workflowSimulationRouteStatus(
  reason: WorkflowSimulationRouteReason
): string {
  if (reason === 'selected') return 'simulated';
  if (reason === 'no_match') return 'inactive';
  if (reason === 'upstream_inactive') return 'skipped';
  return 'indeterminate';
}

function durableRouteReason(
  sourceStatus: string | undefined,
  rowCount: number | null
): WorkflowCanvasRouteReason {
  if (rowCount === null) return 'indeterminate';
  if (rowCount > 0) return 'selected';
  if (sourceStatus === 'succeeded') return 'no_match';
  if (
    sourceStatus === undefined ||
    sourceStatus === 'blocked' ||
    sourceStatus === 'ready' ||
    sourceStatus === 'running'
  ) {
    return 'pending';
  }
  return 'upstream_inactive';
}

function durableRouteStatus(
  reason: WorkflowCanvasRouteReason,
  sourceStatus: string | undefined
): string {
  if (reason === 'selected') return sourceStatus ?? 'blocked';
  if (reason === 'no_match') return 'inactive';
  if (reason === 'pending') return 'pending';
  if (reason === 'indeterminate') return 'unknown';
  return sourceStatus === 'failed' ? 'failed' : 'skipped';
}

/** Explains one workflow route result without relying on color. */
export function workflowRouteReasonText(
  reason: WorkflowCanvasRouteReason
): string {
  if (reason === 'selected') return 'Selected rows used this route.';
  if (reason === 'no_match') return 'No rows matched this route.';
  if (reason === 'pending') {
    return 'This route is pending while the source step is not terminal.';
  }
  if (reason === 'upstream_inactive') return 'The upstream route was inactive.';
  return 'Synthetic output is required before this route can be determined.';
}

function workflowRowCountText(rowCount: number | null): string {
  return rowCount === null ? 'Row count unknown' : `${rowCount} rows`;
}

function shortCanvasError(message: string): string {
  return message.length <= 120 ? message : `${message.slice(0, 117)}…`;
}

function canvasEdgeToWorkflowEdge(edge: WorkflowCanvasEdge): WorkflowEdge {
  return {
    id: edge.id,
    sourceHandle: edge.sourceHandle ?? '',
    sourceNodeId: edge.source,
    targetHandle: edge.targetHandle ?? '',
    targetNodeId: edge.target,
  };
}
