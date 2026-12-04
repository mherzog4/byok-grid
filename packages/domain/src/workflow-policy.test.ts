import { describe, expect, it } from 'vitest';
import {
  inspectWorkflowPublishability,
  workflowDraftGraphSchema,
  workflowGraphSchema,
  workflowNodePorts,
} from './workflow-policy';

const triggerId = '00000000-0000-4000-8000-000000000001';
const actionId = '00000000-0000-4000-8000-000000000002';
const destinationId = '00000000-0000-4000-8000-000000000003';
const filterId = '00000000-0000-4000-8000-000000000004';
const rejectedDestinationId = '00000000-0000-4000-8000-000000000005';
const tableId = '00000000-0000-4000-8000-000000000010';
const columnId = '00000000-0000-4000-8000-000000000011';

function validGraph() {
  return {
    edges: [
      {
        id: '00000000-0000-4000-8000-000000000101',
        sourceHandle: 'rows',
        sourceNodeId: triggerId,
        targetHandle: 'rows',
        targetNodeId: actionId,
      },
      {
        id: '00000000-0000-4000-8000-000000000102',
        sourceHandle: 'rows',
        sourceNodeId: actionId,
        targetHandle: 'rows',
        targetNodeId: destinationId,
      },
    ],
    nodes: [
      {
        configuration: {
          searchQuery: '  ＡＣＭＥ  Corp ',
          tableId,
          viewId: null,
        },
        id: triggerId,
        kind: 'trigger.table_rows',
        name: ' Rows ',
        position: { x: 0, y: 0 },
      },
      {
        configuration: { columnId, mode: 'pending' },
        id: actionId,
        kind: 'action.enrich_column',
        name: 'Enrich',
        position: { x: 250, y: 0 },
      },
      {
        configuration: { destinationId },
        id: destinationId,
        kind: 'destination.send_webhook',
        name: 'Send',
        position: { x: 500, y: 0 },
      },
    ],
    schemaVersion: 1,
    viewport: { x: 10, y: 20, zoom: 1.2 },
  };
}

function filterGraph(connectRejected: boolean) {
  return {
    edges: [
      {
        id: '00000000-0000-4000-8000-000000000103',
        sourceHandle: 'rows',
        sourceNodeId: triggerId,
        targetHandle: 'rows',
        targetNodeId: filterId,
      },
      {
        id: '00000000-0000-4000-8000-000000000104',
        sourceHandle: 'matched',
        sourceNodeId: filterId,
        targetHandle: 'rows',
        targetNodeId: destinationId,
      },
      ...(connectRejected
        ? [
            {
              id: '00000000-0000-4000-8000-000000000105',
              sourceHandle: 'rejected',
              sourceNodeId: filterId,
              targetHandle: 'rows',
              targetNodeId: rejectedDestinationId,
            },
          ]
        : []),
    ],
    nodes: [
      {
        configuration: { searchQuery: null, tableId, viewId: null },
        id: triggerId,
        kind: 'trigger.table_rows' as const,
        name: 'Rows',
        position: { x: 0, y: 0 },
      },
      {
        configuration: {
          filterTree: { children: [], combinator: 'and' as const },
        },
        id: filterId,
        kind: 'logic.filter' as const,
        name: 'Qualified?',
        position: { x: 250, y: 0 },
      },
      {
        configuration: { destinationId },
        id: destinationId,
        kind: 'destination.send_webhook' as const,
        name: 'Matched',
        position: { x: 500, y: -100 },
      },
      ...(connectRejected
        ? [
            {
              configuration: { destinationId: rejectedDestinationId },
              id: rejectedDestinationId,
              kind: 'destination.send_webhook' as const,
              name: 'Rejected',
              position: { x: 500, y: 100 },
            },
          ]
        : []),
    ],
    schemaVersion: 1 as const,
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

describe('workflow graph policy', () => {
  it('allows an incomplete but structurally safe draft', () => {
    expect(
      workflowDraftGraphSchema.parse({
        edges: [],
        nodes: [],
        schemaVersion: 1,
        viewport: { x: 0, y: 0, zoom: 1 },
      })
    ).toMatchObject({ edges: [], nodes: [] });
    expect(() =>
      workflowGraphSchema.parse({
        edges: [],
        nodes: [],
        schemaVersion: 1,
        viewport: { x: 0, y: 0, zoom: 1 },
      })
    ).toThrow(/needs a trigger/);
  });

  it('normalizes a valid portable graph', () => {
    const graph = workflowGraphSchema.parse(validGraph());

    expect(graph.nodes[0]?.name).toBe('Rows');
    if (graph.nodes[0]?.kind !== 'trigger.table_rows') throw new Error();
    expect(graph.nodes[0].configuration.searchQuery).toBe('ACME Corp');
  });

  it('rejects incompatible handles', () => {
    const graph = validGraph();
    graph.edges[0]!.sourceHandle = 'missing';

    expect(() => workflowGraphSchema.parse(graph)).toThrow(
      /incompatible workflow ports/
    );
  });

  it('rejects cycles', () => {
    const graph = validGraph();
    graph.edges.push({
      id: '00000000-0000-4000-8000-000000000103',
      sourceHandle: 'rows',
      sourceNodeId: actionId,
      targetHandle: 'rows',
      targetNodeId: actionId,
    });

    expect(() => workflowGraphSchema.parse(graph)).toThrow(
      /cannot connect to itself|cycles are not supported/
    );
  });

  it('rejects nodes that are not reachable from a trigger', () => {
    const graph = validGraph();
    graph.edges.splice(1, 1);

    expect(() => workflowGraphSchema.parse(graph)).toThrow(
      /needs an input|reachable from a trigger/
    );
  });

  it('rejects a connected path that ends at an action', () => {
    const graph = validGraph();
    graph.edges.splice(1, 1);
    graph.nodes.splice(2, 1);

    expect(
      inspectWorkflowPublishability(workflowDraftGraphSchema.parse(graph)).map(
        (diagnostic) => diagnostic.code
      )
    ).toContain('dead_end');
    expect(() => workflowGraphSchema.parse(graph)).toThrow(
      /ends before reaching a destination/
    );
  });

  it('rejects a connected path that ends at a filter', () => {
    const graph = filterGraph(false);
    graph.edges.splice(1, 1);
    graph.nodes.splice(2, 1);

    expect(
      inspectWorkflowPublishability(workflowDraftGraphSchema.parse(graph)).map(
        (diagnostic) => diagnostic.code
      )
    ).toContain('dead_end');
    expect(() => workflowGraphSchema.parse(graph)).toThrow(
      /ends before reaching a destination/
    );
  });

  it('warns when one filter branch is intentionally unconnected', () => {
    const diagnostics = inspectWorkflowPublishability(
      workflowDraftGraphSchema.parse(filterGraph(false))
    );

    expect(diagnostics).toEqual([
      {
        code: 'unconnected_branch',
        message: 'Rejected output is not connected.',
        nodeId: filterId,
        outputHandle: 'rejected',
        severity: 'warning',
      },
    ]);
    expect(workflowGraphSchema.safeParse(filterGraph(false)).success).toBe(
      true
    );
  });

  it('has no diagnostics for complete matched and rejected branches', () => {
    expect(
      inspectWorkflowPublishability(
        workflowDraftGraphSchema.parse(filterGraph(true))
      )
    ).toEqual([]);
  });

  it('exposes labels and tones without changing persisted port IDs', () => {
    expect(workflowNodePorts('logic.filter').outputs).toEqual([
      { id: 'matched', label: 'Matched', tone: 'positive', type: 'rows' },
      { id: 'rejected', label: 'Rejected', tone: 'negative', type: 'rows' },
    ]);
  });
});
