import { describe, expect, it } from 'vitest';
import type { WorkflowDraftGraph } from './workflow-policy';
import {
  simulateWorkflowGraph,
  type WorkflowSimulationRow,
} from './workflow-simulation';

const ids = {
  column: '00000000-0000-4000-8000-000000000011',
  destinationMatched: '00000000-0000-4000-8000-000000000004',
  destinationRejected: '00000000-0000-4000-8000-000000000005',
  edgeActionFilter: '00000000-0000-4000-8000-000000000103',
  edgeFilterMatched: '00000000-0000-4000-8000-000000000104',
  edgeFilterRejected: '00000000-0000-4000-8000-000000000105',
  edgeTriggerAction: '00000000-0000-4000-8000-000000000102',
  enrich: '00000000-0000-4000-8000-000000000002',
  filter: '00000000-0000-4000-8000-000000000003',
  table: '00000000-0000-4000-8000-000000000010',
  trigger: '00000000-0000-4000-8000-000000000001',
};

const graph: WorkflowDraftGraph = {
  edges: [
    {
      id: ids.edgeTriggerAction,
      sourceHandle: 'rows',
      sourceNodeId: ids.trigger,
      targetHandle: 'rows',
      targetNodeId: ids.enrich,
    },
    {
      id: ids.edgeActionFilter,
      sourceHandle: 'rows',
      sourceNodeId: ids.enrich,
      targetHandle: 'rows',
      targetNodeId: ids.filter,
    },
    {
      id: ids.edgeFilterMatched,
      sourceHandle: 'matched',
      sourceNodeId: ids.filter,
      targetHandle: 'rows',
      targetNodeId: ids.destinationMatched,
    },
    {
      id: ids.edgeFilterRejected,
      sourceHandle: 'rejected',
      sourceNodeId: ids.filter,
      targetHandle: 'rows',
      targetNodeId: ids.destinationRejected,
    },
  ],
  nodes: [
    {
      configuration: { searchQuery: null, tableId: ids.table, viewId: null },
      id: ids.trigger,
      kind: 'trigger.table_rows',
      name: 'Rows',
      position: { x: 0, y: 0 },
    },
    {
      configuration: { columnId: ids.column, mode: 'pending' },
      id: ids.enrich,
      kind: 'action.enrich_column',
      name: 'Enrich',
      position: { x: 200, y: 0 },
    },
    {
      configuration: {
        filterTree: {
          children: [
            { columnId: ids.column, operator: 'number_gt', value: 10 },
          ],
          combinator: 'and',
        },
      },
      id: ids.filter,
      kind: 'logic.filter',
      name: 'Qualified?',
      position: { x: 400, y: 0 },
    },
    {
      configuration: { destinationId: ids.destinationMatched },
      id: ids.destinationMatched,
      kind: 'destination.send_webhook',
      name: 'Matched',
      position: { x: 600, y: -100 },
    },
    {
      configuration: { destinationId: ids.destinationRejected },
      id: ids.destinationRejected,
      kind: 'destination.send_webhook',
      name: 'Rejected',
      position: { x: 600, y: 100 },
    },
  ],
  schemaVersion: 1,
  viewport: { x: 0, y: 0, zoom: 1 },
};

const matchedRow = simulationRow('00000000-0000-4000-8000-000000000201', 20);
const rejectedRow = simulationRow('00000000-0000-4000-8000-000000000202', 5);

function simulationRow(rowId: string, value: number): WorkflowSimulationRow {
  return {
    cells: {
      [ids.column]: {
        status: 'succeeded',
        value: { type: 'number', value },
      },
    },
    rowId,
    searchQuery: 'qualified leads',
    tableId: ids.table,
    triggerNodeId: ids.trigger,
    viewId: '00000000-0000-4000-8000-000000000012',
  };
}

function simulate(rows: readonly WorkflowSimulationRow[]) {
  return simulateWorkflowGraph({
    graph,
    rowsByTriggerId: { [ids.trigger]: rows },
  });
}

describe('workflow simulation', () => {
  it('never chooses a filter branch without synthetic enrichment output', () => {
    const result = simulate([matchedRow, rejectedRow]);

    expect(result.routes[ids.edgeFilterMatched]).toEqual({
      active: false,
      reason: 'indeterminate',
      rowCount: null,
      rows: [],
    });
    expect(result.routes[ids.edgeFilterRejected]).toEqual({
      active: false,
      reason: 'indeterminate',
      rowCount: null,
      rows: [],
    });
  });

  it('reports selected and no-match reasons for a directly simulated filter', () => {
    const triggerEdge = graph.edges[0];
    if (!triggerEdge) throw new Error('Expected a trigger edge fixture.');
    const directGraph: WorkflowDraftGraph = {
      ...graph,
      edges: [
        {
          ...triggerEdge,
          targetNodeId: ids.filter,
        },
        ...graph.edges.slice(2),
      ],
      nodes: graph.nodes.filter((node) => node.id !== ids.enrich),
    };
    const result = simulateWorkflowGraph({
      graph: directGraph,
      rowsByTriggerId: { [ids.trigger]: [matchedRow] },
    });

    expect(result.routes[ids.edgeFilterMatched]).toMatchObject({
      active: true,
      reason: 'selected',
      rowCount: 1,
    });
    expect(result.routes[ids.edgeFilterRejected]).toEqual({
      active: false,
      reason: 'no_match',
      rowCount: 0,
      rows: [],
    });
  });

  it('marks enrichment output and downstream branches indeterminate', () => {
    const result = simulate([matchedRow]);

    expect(result.routes[ids.edgeActionFilter]).toEqual({
      active: false,
      reason: 'indeterminate',
      rowCount: null,
      rows: [],
    });
    expect(result.steps[ids.enrich]).toEqual({
      attempt: 0,
      note: 'Synthetic enrichment output is required to simulate downstream filters and branches.',
      rowCount: null,
      status: 'indeterminate',
    });
    expect(result.steps[ids.filter]).toMatchObject({
      attempt: 0,
      rowCount: null,
      status: 'indeterminate',
    });
    expect(result.steps[ids.destinationMatched]).toMatchObject({
      attempt: 0,
      rowCount: null,
      status: 'indeterminate',
    });
  });

  it('skips downstream work when the trigger input is empty', () => {
    const result = simulate([]);

    expect(result.steps[ids.trigger]).toEqual({
      attempt: 1,
      rowCount: 0,
      status: 'succeeded',
    });
    expect(result.steps[ids.enrich]).toEqual({
      attempt: 0,
      rowCount: 0,
      status: 'skipped',
    });
    expect(result.steps[ids.filter]).toEqual({
      attempt: 0,
      rowCount: 0,
      status: 'skipped',
    });
    expect(result.routes[ids.edgeTriggerAction]).toEqual({
      active: false,
      reason: 'no_match',
      rowCount: 0,
      rows: [],
    });
    expect(result.routes[ids.edgeActionFilter]).toEqual({
      active: false,
      reason: 'upstream_inactive',
      rowCount: 0,
      rows: [],
    });
  });

  it('rejects more than 20 selected rows', () => {
    const rows = Array.from({ length: 21 }, (_, index) =>
      simulationRow(
        `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        index
      )
    );

    expect(() => simulate(rows)).toThrow(/more than 20 rows/);
  });

  it('returns deterministic results', () => {
    expect(simulate([matchedRow, rejectedRow])).toEqual(
      simulate([matchedRow, rejectedRow])
    );
  });
});
