import { describe, expect, it } from 'vitest';
import type { BulkRunMode } from './bulk-run-policy';
import type { WorkflowDraftGraph } from './workflow-policy';
import {
  parseWorkflowSimulationFixtureDraft,
  simulateWorkflowGraph,
  type WorkflowSimulationRow,
} from './workflow-simulation';

const ids = {
  column: '00000000-0000-4000-8000-000000000011',
  otherColumn: '00000000-0000-4000-8000-000000000012',
  destinationMatched: '00000000-0000-4000-8000-000000000004',
  destinationRejected: '00000000-0000-4000-8000-000000000005',
  edgeActionFilter: '00000000-0000-4000-8000-000000000103',
  edgeFilterMatched: '00000000-0000-4000-8000-000000000104',
  edgeFilterRejected: '00000000-0000-4000-8000-000000000105',
  edgeTriggerAction: '00000000-0000-4000-8000-000000000102',
  enrich: '00000000-0000-4000-8000-000000000002',
  filter: '00000000-0000-4000-8000-000000000003',
  formula: '00000000-0000-4000-8000-000000000013',
  formulaDependent: '00000000-0000-4000-8000-000000000014',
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

function directTriggerGraph(triggerCount: number): WorkflowDraftGraph {
  return {
    edges: Array.from({ length: triggerCount }, (_, index) => ({
      id: simulationId(1000 + index),
      sourceHandle: 'rows',
      sourceNodeId: simulationId(2000 + index),
      targetHandle: 'rows',
      targetNodeId: simulationId(3000 + index),
    })),
    nodes: Array.from({ length: triggerCount }, (_, index) => [
      {
        configuration: { searchQuery: null, tableId: ids.table, viewId: null },
        id: simulationId(2000 + index),
        kind: 'trigger.table_rows' as const,
        name: `Trigger ${index + 1}`,
        position: { x: 0, y: index * 100 },
      },
      {
        configuration: { destinationId: simulationId(4000 + index) },
        id: simulationId(3000 + index),
        kind: 'destination.send_webhook' as const,
        name: `Destination ${index + 1}`,
        position: { x: 200, y: index * 100 },
      },
    ]).flat(),
    schemaVersion: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

function simulationId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function simulate(
  rows: readonly WorkflowSimulationRow[],
  syntheticNodeOutputs: Parameters<
    typeof simulateWorkflowGraph
  >[0]['syntheticNodeOutputs'] = {},
  mode: BulkRunMode = 'pending'
) {
  return simulateWorkflowGraph({
    graph: {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.kind === 'action.enrich_column'
          ? {
              ...node,
              configuration: { ...node.configuration, mode },
            }
          : node
      ),
    },
    rowsByTriggerId: { [ids.trigger]: rows },
    syntheticNodeOutputs,
  });
}

describe('workflow simulation', () => {
  it('uses synthetic enrichment output to resolve matched and rejected branches', () => {
    const result = simulate(
      [matchedRow, rejectedRow],
      {
        [ids.enrich]: {
          [matchedRow.rowId]: { type: 'number', value: 20 },
          [rejectedRow.rowId]: { type: 'number', value: 5 },
        },
      },
      'all'
    );

    expect(result.routes[ids.edgeFilterMatched]).toMatchObject({
      active: true,
      reason: 'selected',
      rowCount: 1,
      rows: [expect.objectContaining({ rowId: matchedRow.rowId })],
    });
    expect(result.routes[ids.edgeFilterRejected]).toMatchObject({
      active: true,
      reason: 'selected',
      rowCount: 1,
      rows: [expect.objectContaining({ rowId: rejectedRow.rowId })],
    });
    expect(result.steps[ids.enrich]).toEqual({
      attempt: 1,
      note: 'Used synthetic enrichment output; provider was not called.',
      rowCount: 2,
      status: 'succeeded',
    });
  });

  it('recomputes transitive formula dependents after synthetic enrichment', () => {
    const formulaGraph: WorkflowDraftGraph = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.kind === 'logic.filter'
          ? {
              ...node,
              configuration: {
                filterTree: {
                  children: [
                    {
                      columnId: ids.formulaDependent,
                      operator: 'text_equals' as const,
                      value: 'MATCH',
                    },
                  ],
                  combinator: 'and' as const,
                },
              },
            }
          : node
      ),
    };
    const row: WorkflowSimulationRow = {
      ...matchedRow,
      cells: {
        [ids.column]: {
          status: 'failed',
          value: { type: 'text', value: 'stale' },
        },
        [ids.formula]: {
          status: 'succeeded',
          value: { type: 'text', value: 'REJECT' },
        },
        [ids.formulaDependent]: {
          status: 'succeeded',
          value: { type: 'text', value: 'REJECT' },
        },
      },
    };
    const formulaColumns = [
      {
        columnId: ids.formula,
        configuration: {
          expression: {
            args: [{ columnId: ids.column, type: 'column' as const }],
            function: 'trim' as const,
            type: 'call' as const,
          },
          version: 1 as const,
        },
        tableId: ids.table,
        valueType: 'text' as const,
      },
      {
        columnId: ids.formulaDependent,
        configuration: {
          expression: {
            args: [{ columnId: ids.formula, type: 'column' as const }],
            function: 'upper' as const,
            type: 'call' as const,
          },
          version: 1 as const,
        },
        tableId: ids.table,
        valueType: 'text' as const,
      },
    ];
    const result = simulateWorkflowGraph({
      formulaColumns,
      graph: formulaGraph,
      rowsByTriggerId: { [ids.trigger]: [row] },
      syntheticNodeOutputs: {
        [ids.enrich]: {
          [row.rowId]: { type: 'text', value: ' match ' },
        },
      },
    });

    expect(result.routes[ids.edgeFilterMatched]).toMatchObject({
      active: true,
      reason: 'selected',
      rowCount: 1,
    });
    expect(
      result.routes[ids.edgeActionFilter]?.rows[0]?.cells[ids.formulaDependent]
    ).toEqual({
      status: 'succeeded',
      value: { type: 'text', value: 'MATCH' },
    });

    const unresolved = simulateWorkflowGraph({
      formulaColumns,
      graph: formulaGraph,
      rowsByTriggerId: { [ids.trigger]: [row] },
    });
    expect(unresolved.routes[ids.edgeFilterMatched]).toMatchObject({
      reason: 'indeterminate',
      rowCount: null,
    });
  });

  it('marks branches that depend on missing synthetic enrichment output indeterminate', () => {
    const result = simulate([matchedRow, rejectedRow], {}, 'all');

    expect(result.routes[ids.edgeFilterMatched]).toMatchObject({
      active: false,
      reason: 'indeterminate',
      rowCount: null,
      rows: [],
    });
    expect(result.routes[ids.edgeFilterRejected]).toMatchObject({
      active: false,
      reason: 'indeterminate',
      rowCount: null,
      rows: [],
    });
  });

  it.each(
    [
      {
        cell: {
          status: 'queued' as const,
          value: { type: 'number' as const, value: 20 },
        },
        executes: { all: false, pending: false },
        status: 'pending (queued)',
      },
      {
        cell: {
          status: 'succeeded' as const,
          value: { type: 'number' as const, value: 20 },
        },
        executes: { all: true, pending: false },
        status: 'succeeded',
      },
      {
        cell: {
          status: 'failed' as const,
          value: { type: 'number' as const, value: 20 },
        },
        executes: { all: true, pending: true },
        status: 'failed',
      },
      {
        cell: undefined,
        executes: { all: true, pending: true },
        status: 'empty',
      },
    ].flatMap(({ cell, executes, status }) =>
      (['pending', 'all'] as const).map((mode) => ({
        cell,
        executes: executes[mode],
        mode,
        status,
      }))
    )
  )(
    '$mode mode mirrors real execution for a $status cell',
    ({ cell, executes, mode }) => {
      const row: WorkflowSimulationRow = {
        ...matchedRow,
        cells: cell === undefined ? {} : { [ids.column]: cell },
      };
      const fixture = { type: 'number' as const, value: 5 };
      const withFixture = simulate(
        [row],
        { [ids.enrich]: { [row.rowId]: fixture } },
        mode
      );

      expect(withFixture.routes[ids.edgeFilterMatched]).toMatchObject({
        active: !executes,
        reason: executes ? 'no_match' : 'selected',
        rowCount: executes ? 0 : 1,
      });
      expect(withFixture.routes[ids.edgeFilterRejected]).toMatchObject({
        active: executes,
        reason: executes ? 'selected' : 'no_match',
        rowCount: executes ? 1 : 0,
      });
      expect(
        withFixture.routes[ids.edgeActionFilter]?.rows[0]?.cells[ids.column]
      ).toEqual(executes ? { status: 'succeeded', value: fixture } : cell);

      const withoutFixture = simulate([row], {}, mode);
      if (executes) {
        expect(withoutFixture.steps[ids.enrich]).toMatchObject({
          status: 'indeterminate',
        });
        expect(withoutFixture.routes[ids.edgeFilterMatched]).toMatchObject({
          reason: 'indeterminate',
          rowCount: null,
        });
      } else {
        expect(withoutFixture.steps[ids.enrich]).toMatchObject({
          status: 'succeeded',
        });
        expect(withoutFixture.routes[ids.edgeFilterMatched]).toMatchObject({
          active: true,
          reason: 'selected',
          rowCount: 1,
        });
        expect(
          withoutFixture.routes[ids.edgeActionFilter]?.rows[0]?.cells[
            ids.column
          ]
        ).toEqual(cell);
      }
    }
  );

  it('applies fixtures only to rows selected for enrichment', () => {
    const succeeded = matchedRow;
    const failed: WorkflowSimulationRow = {
      ...rejectedRow,
      cells: {
        [ids.column]: {
          status: 'failed',
          value: { type: 'number', value: 20 },
        },
      },
    };
    const result = simulate([succeeded, failed], {
      [ids.enrich]: {
        [succeeded.rowId]: { type: 'number', value: 5 },
        [failed.rowId]: { type: 'number', value: 5 },
      },
    });

    expect(result.routes[ids.edgeFilterMatched]).toMatchObject({
      active: true,
      rowCount: 1,
      rows: [expect.objectContaining({ rowId: succeeded.rowId })],
    });
    expect(result.routes[ids.edgeFilterRejected]).toMatchObject({
      active: true,
      rowCount: 1,
      rows: [expect.objectContaining({ rowId: failed.rowId })],
    });
  });

  it('resolves a downstream filter that uses only unrelated known values', () => {
    const unrelatedGraph: WorkflowDraftGraph = {
      ...graph,
      nodes: graph.nodes.map((node) => {
        if (node.kind !== 'logic.filter') return node;
        return {
          ...node,
          configuration: {
            filterTree: {
              children: [
                {
                  columnId: ids.otherColumn,
                  operator: 'number_gt' as const,
                  value: 10,
                },
              ],
              combinator: 'and' as const,
            },
          },
        };
      }),
    };
    const row = {
      ...matchedRow,
      cells: {
        ...matchedRow.cells,
        [ids.column]: {
          status: 'failed' as const,
          value: { type: 'number' as const, value: 20 },
        },
        [ids.otherColumn]: {
          status: 'succeeded' as const,
          value: { type: 'number' as const, value: 20 },
        },
      },
    };
    const result = simulateWorkflowGraph({
      graph: unrelatedGraph,
      rowsByTriggerId: { [ids.trigger]: [row] },
      syntheticNodeOutputs: {},
    });

    expect(result.steps[ids.enrich]).toMatchObject({ status: 'indeterminate' });
    expect(result.routes[ids.edgeFilterMatched]).toMatchObject({
      active: true,
      reason: 'selected',
      rowCount: 1,
    });
    expect(result.routes[ids.edgeFilterRejected]).toMatchObject({
      active: false,
      reason: 'no_match',
      rowCount: 0,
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
    const result = simulate([matchedRow], {}, 'all');

    expect(result.routes[ids.edgeActionFilter]).toMatchObject({
      active: true,
      reason: 'selected',
      rowCount: 1,
    });
    expect(result.steps[ids.enrich]).toEqual({
      attempt: 0,
      note: 'Synthetic enrichment output is missing for one or more rows.',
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

  it('keeps a second trigger indeterminate when the first consumes the row budget', () => {
    const multiTriggerGraph = directTriggerGraph(2);
    const firstTriggerId = simulationId(2000);
    const secondTriggerId = simulationId(2001);
    const secondEdgeId = simulationId(1001);
    const secondDestinationId = simulationId(3001);
    const rows = Array.from({ length: 20 }, (_, index) => ({
      ...simulationRow(simulationId(5000 + index), index),
      triggerNodeId: firstTriggerId,
    }));

    const result = simulateWorkflowGraph({
      graph: multiTriggerGraph,
      omittedTriggerReasons: { [secondTriggerId]: 'budget_exhausted' },
      rowsByTriggerId: { [firstTriggerId]: rows },
    });

    expect(result.steps[secondTriggerId]).toMatchObject({
      note: expect.stringContaining('20-row simulation budget'),
      rowCount: null,
      status: 'indeterminate',
    });
    expect(result.routes[secondEdgeId]).toMatchObject({
      active: false,
      note: expect.stringContaining('20-row simulation budget'),
      reason: 'indeterminate',
      rowCount: null,
    });
    expect(result.steps[secondDestinationId]).toMatchObject({
      rowCount: null,
      status: 'indeterminate',
    });
    expect(Object.values(result.routes)).not.toContainEqual(
      expect.objectContaining({ reason: 'upstream_inactive' })
    );
  });

  it('keeps triggers beyond the 20-row budget indeterminate', () => {
    const triggerCount = 21;
    const multiTriggerGraph = directTriggerGraph(triggerCount);
    const rowsByTriggerId = Object.fromEntries(
      Array.from({ length: 20 }, (_, index) => {
        const triggerNodeId = simulationId(2000 + index);
        return [
          triggerNodeId,
          [
            {
              ...simulationRow(simulationId(6000 + index), index),
              triggerNodeId,
            },
          ],
        ];
      })
    );
    const omittedTriggerId = simulationId(2020);
    const omittedEdgeId = simulationId(1020);

    const result = simulateWorkflowGraph({
      graph: multiTriggerGraph,
      omittedTriggerReasons: {
        [omittedTriggerId]: 'budget_exhausted',
      },
      rowsByTriggerId,
    });

    expect(result.steps[omittedTriggerId]).toMatchObject({
      rowCount: null,
      status: 'indeterminate',
    });
    expect(result.routes[omittedEdgeId]).toMatchObject({
      reason: 'indeterminate',
      rowCount: null,
    });
    expect(result.routes[omittedEdgeId]?.reason).not.toBe('no_match');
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

  it('rejects malformed synthetic output', () => {
    expect(() =>
      simulateWorkflowGraph({
        graph,
        rowsByTriggerId: { [ids.trigger]: [matchedRow] },
        syntheticNodeOutputs: {
          [ids.enrich]: {
            [matchedRow.rowId]: { type: 'number', value: Number.NaN },
          },
        },
      })
    ).toThrow();
  });

  it('rejects more than 20 synthetic fixtures', () => {
    expect(() =>
      simulateWorkflowGraph({
        graph,
        rowsByTriggerId: { [ids.trigger]: [matchedRow] },
        syntheticNodeOutputs: {
          [ids.enrich]: Object.fromEntries(
            Array.from({ length: 21 }, (_, index) => [
              `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
              { type: 'number' as const, value: index },
            ])
          ),
        },
      })
    ).toThrow(/more than 20 synthetic fixtures/);
  });

  it('bounds JSON fixture size and depth', () => {
    expect(() =>
      parseWorkflowSimulationFixtureDraft(
        'json',
        JSON.stringify({
          one: {
            two: {
              three: {
                four: { five: { six: { seven: { eight: { nine: true } } } } },
              },
            },
          },
        })
      )
    ).toThrow(/8 levels/);
    expect(() =>
      parseWorkflowSimulationFixtureDraft(
        'json',
        JSON.stringify('x'.repeat(16_385))
      )
    ).toThrow(/16 KiB/);
  });

  it('returns deterministic results', () => {
    expect(simulate([matchedRow, rejectedRow])).toEqual(
      simulate([matchedRow, rejectedRow])
    );
  });
});
