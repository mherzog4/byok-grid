import { z } from 'zod';
import { bulkRunModeSchema } from './bulk-run-policy';
import { entityIdSchema } from './identifiers';
import { gridSearchQuerySchema } from './grid-search-policy';
import { gridViewFilterTreeSchema } from './grid-view-policy';

export const MAXIMUM_WORKFLOW_NODES = 100;
export const MAXIMUM_WORKFLOW_EDGES = 200;

export const workflowNameSchema = z
  .string()
  .transform((value) => value.trim().normalize('NFKC'))
  .pipe(z.string().min(1).max(80));

const workflowNodeBase = {
  id: entityIdSchema,
  name: workflowNameSchema,
  position: z.strictObject({
    x: z.number().finite().min(-1_000_000).max(1_000_000),
    y: z.number().finite().min(-1_000_000).max(1_000_000),
  }),
};

const tableRowsTriggerNodeSchema = z.strictObject({
  ...workflowNodeBase,
  configuration: z.strictObject({
    searchQuery: gridSearchQuerySchema.nullable().default(null),
    tableId: entityIdSchema,
    viewId: entityIdSchema.nullable().default(null),
  }),
  kind: z.literal('trigger.table_rows'),
});

const enrichColumnNodeSchema = z.strictObject({
  ...workflowNodeBase,
  configuration: z.strictObject({
    columnId: entityIdSchema,
    mode: bulkRunModeSchema.default('pending'),
  }),
  kind: z.literal('action.enrich_column'),
});

const filterNodeSchema = z.strictObject({
  ...workflowNodeBase,
  configuration: z.strictObject({
    filterTree: gridViewFilterTreeSchema,
  }),
  kind: z.literal('logic.filter'),
});

const writeTableNodeSchema = z.strictObject({
  ...workflowNodeBase,
  configuration: z.strictObject({
    columnMappings: z
      .array(
        z.strictObject({
          sourceColumnId: entityIdSchema,
          targetColumnId: entityIdSchema,
        })
      )
      .min(1)
      .max(256),
    tableId: entityIdSchema,
  }),
  kind: z.literal('destination.write_table'),
});

const sendWebhookNodeSchema = z.strictObject({
  ...workflowNodeBase,
  configuration: z.strictObject({
    destinationId: entityIdSchema,
  }),
  kind: z.literal('destination.send_webhook'),
});

export const workflowNodeSchema = z.discriminatedUnion('kind', [
  tableRowsTriggerNodeSchema,
  enrichColumnNodeSchema,
  filterNodeSchema,
  writeTableNodeSchema,
  sendWebhookNodeSchema,
]);
export type WorkflowNode = z.infer<typeof workflowNodeSchema>;
export type WorkflowNodeKind = WorkflowNode['kind'];

export const workflowEdgeSchema = z.strictObject({
  id: entityIdSchema,
  sourceHandle: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
  sourceNodeId: entityIdSchema,
  targetHandle: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
  targetNodeId: entityIdSchema,
});
export type WorkflowEdge = z.infer<typeof workflowEdgeSchema>;

const workflowGraphShapeSchema = z.strictObject({
  edges: z.array(workflowEdgeSchema).max(MAXIMUM_WORKFLOW_EDGES),
  nodes: z.array(workflowNodeSchema).max(MAXIMUM_WORKFLOW_NODES),
  schemaVersion: z.literal(1),
  viewport: z
    .strictObject({
      x: z.number().finite(),
      y: z.number().finite(),
      zoom: z.number().finite().min(0.1).max(4),
    })
    .default({ x: 0, y: 0, zoom: 1 }),
});

export const workflowDraftGraphSchema = workflowGraphShapeSchema.superRefine(
  validateWorkflowGraphStructure
);
export type WorkflowDraftGraph = z.infer<typeof workflowDraftGraphSchema>;

export const workflowGraphSchema = workflowGraphShapeSchema.superRefine(
  (graph, context) => {
    validateWorkflowGraphStructure(graph, context);
    addPublishDiagnosticIssues(graph, context);
  }
);

export type WorkflowGraph = z.infer<typeof workflowGraphSchema>;

export const workflowDefinitionRequestSchema = z.strictObject({
  graph: workflowDraftGraphSchema,
  name: workflowNameSchema,
});

export const workflowDraftUpdateRequestSchema = z.strictObject({
  expectedRevision: z.number().int().min(1),
  graph: workflowDraftGraphSchema,
  name: workflowNameSchema,
});

/**
 * The complete payload allowed to cross the SQLite outbox → scheduler boundary.
 * Published plans, mutable inputs, and credentials are resolved by ID at run
 * time so scheduler history cannot become another workflow authority.
 */
export const workflowRunDispatchInputSchema = z.strictObject({
  runId: entityIdSchema,
  workspaceId: entityIdSchema,
});
export type WorkflowRunDispatchInput = z.infer<
  typeof workflowRunDispatchInputSchema
>;

type WorkflowPort = Readonly<{
  id: string;
  label: string;
  tone: 'negative' | 'neutral' | 'positive';
  type: 'rows';
}>;

const nodePorts: Record<
  WorkflowNodeKind,
  Readonly<{
    inputs: readonly WorkflowPort[];
    outputs: readonly WorkflowPort[];
  }>
> = {
  'trigger.table_rows': {
    inputs: [],
    outputs: [{ id: 'rows', label: 'Rows', tone: 'neutral', type: 'rows' }],
  },
  'action.enrich_column': {
    inputs: [{ id: 'rows', label: 'Rows', tone: 'neutral', type: 'rows' }],
    outputs: [{ id: 'rows', label: 'Rows', tone: 'neutral', type: 'rows' }],
  },
  'logic.filter': {
    inputs: [{ id: 'rows', label: 'Rows', tone: 'neutral', type: 'rows' }],
    outputs: [
      { id: 'matched', label: 'Matched', tone: 'positive', type: 'rows' },
      { id: 'rejected', label: 'Rejected', tone: 'negative', type: 'rows' },
    ],
  },
  'destination.write_table': {
    inputs: [{ id: 'rows', label: 'Rows', tone: 'neutral', type: 'rows' }],
    outputs: [],
  },
  'destination.send_webhook': {
    inputs: [{ id: 'rows', label: 'Rows', tone: 'neutral', type: 'rows' }],
    outputs: [],
  },
};

/** Returns the portable input and output metadata for a workflow node kind. */
export function workflowNodePorts(kind: WorkflowNodeKind) {
  return nodePorts[kind];
}

/** Stable code for a workflow publish diagnostic. */
export type WorkflowPublishDiagnosticCode =
  | 'missing_trigger'
  | 'missing_destination'
  | 'missing_input'
  | 'unreachable_node'
  | 'dead_end'
  | 'path_without_destination'
  | 'unconnected_branch';

/** A publish error or compatibility warning tied to portable graph IDs. */
export interface WorkflowPublishDiagnostic {
  /** Stable machine-readable diagnostic code. */
  readonly code: WorkflowPublishDiagnosticCode;
  /** Edge associated with the diagnostic, when applicable. */
  readonly edgeId?: string;
  /** Human-readable diagnostic message. */
  readonly message: string;
  /** Node associated with the diagnostic, when applicable. */
  readonly nodeId?: string;
  /** Unconnected output handle associated with the diagnostic. */
  readonly outputHandle?: string;
  /** Whether the diagnostic blocks publishing. */
  readonly severity: 'error' | 'warning';
}

/**
 * Inspects a structurally valid draft for all publish errors and branch warnings.
 *
 * Unconnected filter branches remain warnings for compatibility with workflows
 * that intentionally activate only one filter result.
 */
export function inspectWorkflowPublishability(
  graph: WorkflowDraftGraph
): readonly WorkflowPublishDiagnostic[] {
  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const outgoing = new Map<string, WorkflowEdge[]>();
  const incomingCount = new Map<string, number>(
    graph.nodes.map((node) => [node.id, 0] as const)
  );
  for (const edge of graph.edges) {
    if (
      !nodesById.has(edge.sourceNodeId) ||
      !nodesById.has(edge.targetNodeId)
    ) {
      continue;
    }
    outgoing.set(edge.sourceNodeId, [
      ...(outgoing.get(edge.sourceNodeId) ?? []),
      edge,
    ]);
    incomingCount.set(
      edge.targetNodeId,
      (incomingCount.get(edge.targetNodeId) ?? 0) + 1
    );
  }

  const diagnostics: WorkflowPublishDiagnostic[] = [];
  const triggers = graph.nodes.filter(
    (node) => node.kind === 'trigger.table_rows'
  );
  const destinations = graph.nodes.filter((node) =>
    node.kind.startsWith('destination.')
  );
  if (triggers.length === 0) {
    diagnostics.push({
      code: 'missing_trigger',
      message: 'A workflow needs a trigger.',
      severity: 'error',
    });
  }
  if (destinations.length === 0) {
    diagnostics.push({
      code: 'missing_destination',
      message: 'A workflow needs at least one destination.',
      severity: 'error',
    });
  }

  for (const node of graph.nodes) {
    if (
      node.kind !== 'trigger.table_rows' &&
      (incomingCount.get(node.id) ?? 0) === 0
    ) {
      diagnostics.push({
        code: 'missing_input',
        message: 'Every non-trigger node needs an input.',
        nodeId: node.id,
        severity: 'error',
      });
    }
    if (node.kind === 'logic.filter') {
      const connectedHandles = new Set(
        (outgoing.get(node.id) ?? []).map((edge) => edge.sourceHandle)
      );
      for (const port of workflowNodePorts(node.kind).outputs) {
        if (!connectedHandles.has(port.id)) {
          diagnostics.push({
            code: 'unconnected_branch',
            message: `${port.label} output is not connected.`,
            nodeId: node.id,
            outputHandle: port.id,
            severity: 'warning',
          });
        }
      }
    }
  }

  const reachable = reachableNodeIds(
    triggers.map((node) => node.id),
    outgoing
  );
  for (const node of graph.nodes) {
    if (!reachable.has(node.id)) {
      diagnostics.push({
        code: 'unreachable_node',
        message: 'Every workflow node must be reachable from a trigger.',
        nodeId: node.id,
        severity: 'error',
      });
    }
  }

  const destinationReachable = nodesReachingDestinations(
    destinations.map((node) => node.id),
    graph.edges
  );
  for (const node of graph.nodes) {
    if (
      reachable.has(node.id) &&
      !node.kind.startsWith('destination.') &&
      (outgoing.get(node.id) ?? []).length === 0
    ) {
      diagnostics.push({
        code: 'dead_end',
        message: 'A workflow path ends before reaching a destination.',
        nodeId: node.id,
        severity: 'error',
      });
    }
  }
  for (const edge of graph.edges) {
    if (
      reachable.has(edge.sourceNodeId) &&
      !destinationReachable.has(edge.targetNodeId)
    ) {
      diagnostics.push({
        code: 'path_without_destination',
        edgeId: edge.id,
        message: 'A connected workflow path does not reach a destination.',
        severity: 'error',
      });
    }
  }

  return diagnostics;
}

function validateWorkflowGraphStructure(
  graph: {
    edges: WorkflowEdge[];
    nodes: WorkflowNode[];
  },
  context: z.RefinementCtx
) {
  const nodesById = new Map<string, WorkflowNode>();
  for (const [index, node] of graph.nodes.entries()) {
    if (nodesById.has(node.id)) {
      context.addIssue({
        code: 'custom',
        message: 'Workflow node IDs must be unique.',
        path: ['nodes', index, 'id'],
      });
    }
    nodesById.set(node.id, node);
  }

  const edgeIds = new Set<string>();
  const occupiedInputs = new Set<string>();
  const outgoing = new Map<string, string[]>();
  const incomingCount = new Map<string, number>(
    graph.nodes.map((node) => [node.id, 0] as const)
  );
  for (const [index, edge] of graph.edges.entries()) {
    if (edgeIds.has(edge.id)) {
      context.addIssue({
        code: 'custom',
        message: 'Workflow edge IDs must be unique.',
        path: ['edges', index, 'id'],
      });
    }
    edgeIds.add(edge.id);

    const source = nodesById.get(edge.sourceNodeId);
    const target = nodesById.get(edge.targetNodeId);
    if (!source || !target) {
      context.addIssue({
        code: 'custom',
        message: 'Every edge endpoint must reference a workflow node.',
        path: ['edges', index],
      });
      continue;
    }
    if (source.id === target.id) {
      context.addIssue({
        code: 'custom',
        message: 'A workflow node cannot connect to itself.',
        path: ['edges', index],
      });
      continue;
    }

    const sourcePort = workflowNodePorts(source.kind).outputs.find(
      (port) => port.id === edge.sourceHandle
    );
    const targetPort = workflowNodePorts(target.kind).inputs.find(
      (port) => port.id === edge.targetHandle
    );
    if (!sourcePort || !targetPort || sourcePort.type !== targetPort.type) {
      context.addIssue({
        code: 'custom',
        message: 'The edge connects incompatible workflow ports.',
        path: ['edges', index],
      });
      continue;
    }

    const inputKey = `${target.id}:${targetPort.id}`;
    if (occupiedInputs.has(inputKey)) {
      context.addIssue({
        code: 'custom',
        message: 'A workflow input can have only one incoming edge.',
        path: ['edges', index, 'targetHandle'],
      });
    }
    occupiedInputs.add(inputKey);
    outgoing.set(source.id, [...(outgoing.get(source.id) ?? []), target.id]);
    incomingCount.set(target.id, (incomingCount.get(target.id) ?? 0) + 1);
  }

  const remainingIncoming = new Map(incomingCount);
  const acyclicQueue = graph.nodes
    .filter((node) => (remainingIncoming.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
  let visited = 0;
  while (acyclicQueue.length > 0) {
    const nodeId = acyclicQueue.pop()!;
    visited += 1;
    for (const targetId of outgoing.get(nodeId) ?? []) {
      const nextCount = (remainingIncoming.get(targetId) ?? 0) - 1;
      remainingIncoming.set(targetId, nextCount);
      if (nextCount === 0) acyclicQueue.push(targetId);
    }
  }
  if (visited !== graph.nodes.length) {
    context.addIssue({
      code: 'custom',
      message: 'Workflow cycles are not supported.',
    });
  }
}

function addPublishDiagnosticIssues(
  graph: WorkflowDraftGraph,
  context: z.RefinementCtx
): void {
  const nodeIndexes = new Map(
    graph.nodes.map((node, index) => [node.id, index] as const)
  );
  const edgeIndexes = new Map(
    graph.edges.map((edge, index) => [edge.id, index] as const)
  );
  for (const diagnostic of inspectWorkflowPublishability(graph)) {
    if (diagnostic.severity === 'warning') continue;
    const nodeIndex = diagnostic.nodeId
      ? nodeIndexes.get(diagnostic.nodeId)
      : undefined;
    const edgeIndex = diagnostic.edgeId
      ? edgeIndexes.get(diagnostic.edgeId)
      : undefined;
    context.addIssue({
      code: 'custom',
      message: diagnostic.message,
      path:
        nodeIndex !== undefined
          ? ['nodes', nodeIndex]
          : edgeIndex !== undefined
            ? ['edges', edgeIndex]
            : [],
    });
  }
}

function reachableNodeIds(
  entryNodeIds: readonly string[],
  outgoing: ReadonlyMap<string, readonly WorkflowEdge[]>
): Set<string> {
  const reachable = new Set<string>();
  const pending = [...entryNodeIds];
  while (pending.length > 0) {
    const nodeId = pending.pop();
    if (nodeId === undefined || reachable.has(nodeId)) continue;
    reachable.add(nodeId);
    pending.push(
      ...(outgoing.get(nodeId) ?? []).map((edge) => edge.targetNodeId)
    );
  }
  return reachable;
}

function nodesReachingDestinations(
  destinationNodeIds: readonly string[],
  edges: readonly WorkflowEdge[]
): Set<string> {
  const incoming = new Map<string, string[]>();
  for (const edge of edges) {
    incoming.set(edge.targetNodeId, [
      ...(incoming.get(edge.targetNodeId) ?? []),
      edge.sourceNodeId,
    ]);
  }
  const reaching = new Set<string>();
  const pending = [...destinationNodeIds];
  while (pending.length > 0) {
    const nodeId = pending.pop();
    if (nodeId === undefined || reaching.has(nodeId)) continue;
    reaching.add(nodeId);
    pending.push(...(incoming.get(nodeId) ?? []));
  }
  return reaching;
}
