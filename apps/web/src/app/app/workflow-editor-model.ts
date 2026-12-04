import {
  workflowDraftGraphSchema,
  workflowNodePorts,
  type WorkflowDraftGraph,
  type WorkflowEdge,
  type WorkflowNode,
  type WorkflowPublishDiagnostic,
  type WorkflowRowReference,
  type WorkflowSimulation,
} from '@byok-grid/domain';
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

/** Transient status shown on a workflow node. */
export interface WorkflowCanvasStepOverlay {
  attempt: number;
  errorMessage?: string;
  note?: string;
  rowCount: number;
  status: string;
}

/** Transient status shown on a workflow route. */
export interface WorkflowCanvasRouteOverlay extends WorkflowCanvasStepOverlay {
  active: boolean;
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
      sampleRows: WorkflowRowReference[];
      truncated: boolean;
    }>;
    status: string;
    stepId: string;
  }>;
  workspaceId: string;
}

/** The transient React Flow representation of a portable workflow graph. */
export interface WorkflowCanvasModel {
  edges: WorkflowCanvasEdge[];
  nodes: WorkflowCanvasNode[];
  viewport: Viewport;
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

/** Applies diagnostics and transient execution data without changing portable graph data. */
export function decorateWorkflowCanvas(
  model: WorkflowCanvasModel,
  diagnostics: readonly WorkflowPublishDiagnostic[],
  overlay?: {
    routes: Readonly<Record<string, WorkflowCanvasRouteOverlay>>;
    steps: Readonly<Record<string, WorkflowCanvasStepOverlay>>;
  }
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
        ? ` ${routeOverlay.rowCount} rows. ${routeOverlay.status}. Attempt ${routeOverlay.attempt}.`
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
      Object.entries(simulation.routes).map(([edgeId, route]) => [
        edgeId,
        {
          active: route.active,
          attempt: route.active ? 1 : 0,
          rowCount: route.rowCount,
          rowLinks: route.rows.map((row, index) => ({
            href: workflowRowHref(workspaceId, row),
            label: `Open row ${index + 1}`,
          })),
          status: route.active ? 'simulated' : 'inactive',
        },
      ])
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

/** Adapts one durable run to overlays when it belongs to the active draft. */
export function workflowRunToCanvasOverlay(
  model: WorkflowCanvasModel,
  run: WorkflowRunOverlay,
  draftDigest: string
):
  | { kind: 'mismatch' }
  | {
      kind: 'overlay';
      routes: Record<string, WorkflowCanvasRouteOverlay>;
      steps: Record<string, WorkflowCanvasStepOverlay>;
    } {
  if (run.graphDigest !== draftDigest) return { kind: 'mismatch' };

  const runSteps = new Map(run.steps.map((step) => [step.stepId, step]));
  const routes = Object.fromEntries(
    model.edges.map((edge) => {
      const sourceStep = runSteps.get(edge.source);
      const handle = sourceStep?.outputSummary.find(
        (summary) => summary.handle === edge.sourceHandle
      );
      const rowCount = handle?.rowCount ?? 0;
      return [
        edge.id,
        {
          active: rowCount > 0,
          attempt: sourceStep?.attempt ?? 0,
          ...(sourceStep?.errorMessage
            ? { errorMessage: shortCanvasError(sourceStep.errorMessage) }
            : {}),
          rowCount,
          rowLinks: (handle?.sampleRows ?? []).map((row, index) => ({
            href: workflowRowHref(run.workspaceId, row),
            label: `Open row ${index + 1}`,
          })),
          status: sourceStep?.status ?? 'blocked',
        },
      ];
    })
  );
  const inboundCount = new Map<string, number>();
  for (const edge of model.edges) {
    inboundCount.set(edge.target, routes[edge.id]?.rowCount ?? 0);
  }
  const steps = Object.fromEntries(
    model.nodes.map((node) => {
      const step = runSteps.get(node.id);
      const handleCount = step?.outputSummary.reduce(
        (total, handle) => total + handle.rowCount,
        0
      );
      return [
        node.id,
        {
          attempt: step?.attempt ?? 0,
          ...(step?.errorMessage
            ? { errorMessage: shortCanvasError(step.errorMessage) }
            : {}),
          rowCount: node.data.node.kind.startsWith('destination.')
            ? (inboundCount.get(node.id) ?? 0)
            : (handleCount ?? step?.destinationRowCount ?? 0),
          status: step?.status ?? 'blocked',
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

/** Builds the stable grid URL for a bounded workflow row reference. */
export function workflowRowHref(
  workspaceId: string,
  row: WorkflowRowReference
): string {
  const query = new URLSearchParams({
    row: row.rowId,
    table: row.tableId,
    workspace: workspaceId,
  });
  return `/app?${query}`;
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
