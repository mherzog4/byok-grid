import { describe, expect, it } from 'vitest';
import {
  canConnectWorkflowNodes,
  decorateWorkflowCanvas,
  mergeWorkflowPickerResources,
  mergeWorkflowRunsAfterHistoryResponse,
  selectWorkflowCanvasOverlay,
  selectWorkflowRunAfterHistoryResponse,
  updateWorkflowSampleSelection,
  updateWorkflowSyntheticFixtureDrafts,
  validateWorkflowSyntheticFixtureDrafts,
  workflowCanvasToDraft,
  workflowDraftToCanvas,
  workflowGraphIdentity,
  workflowPortAriaLabel,
  workflowRowHref,
  workflowRunAccessibleLabel,
  workflowRunToCanvasOverlay,
  workflowSampleSelectionIdentity,
  workflowSimulationToCanvasOverlay,
  workflowSyntheticFixtureKey,
  type WorkflowSampleSelection,
} from './workflow-editor-model';

const triggerId = '00000000-0000-4000-8000-000000000001';
const filterId = '00000000-0000-4000-8000-000000000002';
const destinationId = '00000000-0000-4000-8000-000000000003';
const rejectedDestinationId = '00000000-0000-4000-8000-000000000004';
const tableId = '00000000-0000-4000-8000-000000000011';
const rowId = '00000000-0000-4000-8000-000000000021';

const durableBinding = {
  graphDigest: 'same',
  workflowId: 'workflow-1',
  workflowVersion: 1,
};

describe('workflow picker resources', () => {
  it('uses current navigation props while retaining installed template resources', () => {
    const installed = [
      { id: 'template-table', name: 'Installed template table' },
      { id: 'shared-table', name: 'Installed stale name' },
    ];

    expect(
      mergeWorkflowPickerResources(
        [{ id: 'first-table', name: 'First table' }],
        installed
      )
    ).toEqual([{ id: 'first-table', name: 'First table' }, ...installed]);
    expect(
      mergeWorkflowPickerResources(
        [
          { id: 'second-table', name: 'Second table' },
          { id: 'shared-table', name: 'Current shared table' },
        ],
        installed
      )
    ).toEqual([
      { id: 'second-table', name: 'Second table' },
      { id: 'shared-table', name: 'Current shared table' },
      { id: 'template-table', name: 'Installed template table' },
    ]);
  });
});

function durableRun(sourceStatus: string) {
  return {
    errorCode: null,
    errorMessage: null,
    graphDigest: 'same',
    id: 'run-1',
    status: sourceStatus,
    steps: [
      {
        attempt: sourceStatus === 'running' ? 1 : 0,
        destinationRowCount: null,
        errorCode: null,
        errorMessage: null,
        kind: 'logic.filter',
        outputSummary: [
          {
            gridContext: null,
            handle: 'matched',
            rowCount: 0,
            sampleRows: [],
            truncated: false,
          },
          {
            gridContext: null,
            handle: 'rejected',
            rowCount: 0,
            sampleRows: [],
            truncated: false,
          },
        ],
        status: sourceStatus,
        stepId: filterId,
      },
    ],
    workflowId: 'workflow-1',
    workflowVersion: 1,
    workspaceId: 'workspace-1',
  };
}

function draft() {
  return {
    edges: [
      {
        id: '00000000-0000-4000-8000-000000000101',
        sourceHandle: 'rows',
        sourceNodeId: triggerId,
        targetHandle: 'rows',
        targetNodeId: filterId,
      },
      {
        id: '00000000-0000-4000-8000-000000000102',
        sourceHandle: 'matched',
        sourceNodeId: filterId,
        targetHandle: 'rows',
        targetNodeId: destinationId,
      },
    ],
    nodes: [
      {
        configuration: { searchQuery: null, tableId, viewId: null },
        id: triggerId,
        kind: 'trigger.table_rows',
        name: 'Rows',
        position: { x: 0, y: 0 },
      },
      {
        configuration: {
          filterTree: { children: [], combinator: 'and' },
        },
        id: filterId,
        kind: 'logic.filter',
        name: 'Qualified?',
        position: { x: 300, y: 0 },
      },
      {
        configuration: {
          destinationId: '00000000-0000-4000-8000-000000000012',
        },
        id: destinationId,
        kind: 'destination.send_webhook',
        name: 'Send matched',
        position: { x: 600, y: -100 },
      },
      {
        configuration: {
          destinationId: '00000000-0000-4000-8000-000000000013',
        },
        id: rejectedDestinationId,
        kind: 'destination.send_webhook',
        name: 'Send rejected',
        position: { x: 600, y: 100 },
      },
    ],
    schemaVersion: 1,
    viewport: { x: 25, y: 50, zoom: 1.2 },
  } as const;
}

describe('workflow editor model', () => {
  it('round-trips only the portable graph', () => {
    const canvas = workflowDraftToCanvas(draft());
    canvas.nodes[0]!.selected = true;
    canvas.nodes[0]!.measured = { height: 100, width: 200 };
    canvas.nodes[0]!.data.overlay = {
      attempt: 1,
      rowCount: 2,
      status: 'succeeded',
    };
    canvas.edges[0]!.data!.overlay = {
      active: true,
      attempt: 1,
      reason: 'selected',
      rowCount: 2,
      rowLinks: [],
      status: 'succeeded',
    };

    expect(
      workflowCanvasToDraft(canvas.nodes, canvas.edges, canvas.viewport)
    ).toEqual(draft());
  });

  it('creates both named filter branches for separate inputs', () => {
    const canvas = workflowDraftToCanvas(draft());
    expect(canvas.edges[1]?.data).toMatchObject({
      branchLabel: 'Matched',
      branchTone: 'positive',
    });
    expect(
      canConnectWorkflowNodes(canvas.nodes, canvas.edges, {
        source: filterId,
        sourceHandle: 'rejected',
        target: rejectedDestinationId,
        targetHandle: 'rows',
      })
    ).toBe(true);
  });

  it('maps run status and bounded row links by portable IDs', () => {
    const canvas = workflowDraftToCanvas(draft());
    const adapted = workflowRunToCanvasOverlay(
      canvas,
      {
        errorCode: null,
        errorMessage: null,
        graphDigest: 'same',
        id: 'run-1',
        status: 'succeeded',
        steps: [
          {
            attempt: 2,
            destinationRowCount: null,
            errorCode: null,
            errorMessage: null,
            kind: 'logic.filter',
            outputSummary: [
              {
                gridContext: {
                  searchQuery: 'qualified leads',
                  tableId,
                  triggerNodeId: triggerId,
                  viewId: '00000000-0000-4000-8000-000000000014',
                },
                handle: 'matched',
                rowCount: 3,
                sampleRows: [{ rowId, tableId }],
                truncated: true,
              },
            ],
            status: 'succeeded',
            stepId: filterId,
          },
        ],
        workflowId: 'workflow-1',
        workflowVersion: 2,
        workspaceId: 'workspace-1',
      },
      {
        graphDigest: 'same',
        workflowId: 'workflow-1',
        workflowVersion: 2,
      }
    );
    expect(adapted.kind).toBe('overlay');
    if (adapted.kind !== 'overlay') throw new Error('Expected an overlay.');
    const decorated = decorateWorkflowCanvas(canvas, [], adapted);
    expect(decorated.edges[1]).toMatchObject({
      ariaLabel:
        'Qualified? matched branch to Send matched. 3 rows. succeeded. Selected rows used this route. Attempt 2.',
      data: {
        overlay: {
          attempt: 2,
          rowCount: 3,
          completeRowsLink: {
            href: `/app?table=${tableId}&workspace=workspace-1&view=00000000-0000-4000-8000-000000000014&search=qualified+leads`,
            label: 'Open all relevant rows',
          },
          reason: 'selected',
          rowLinks: [
            {
              href: `/app?table=${tableId}&workspace=workspace-1&view=00000000-0000-4000-8000-000000000014&search=qualified+leads&row=${rowId}`,
              label: 'Open row 1',
            },
          ],
          status: 'succeeded',
        },
      },
    });
  });

  it('preserves loaded trigger context in simulated row and complete-view links', () => {
    const rows = Array.from({ length: 6 }, (_, index) => ({
      cells: {},
      rowId: `00000000-0000-4000-8000-${String(index + 31).padStart(12, '0')}`,
      searchQuery: 'qualified leads',
      tableId,
      triggerNodeId: triggerId,
      viewId: '00000000-0000-4000-8000-000000000014',
    }));
    const overlay = workflowSimulationToCanvasOverlay(
      {
        routes: {
          route: {
            active: true,
            reason: 'selected',
            rowCount: 6,
            rows,
          },
        },
        steps: {},
      },
      'workspace-1'
    );

    expect(overlay.routes.route).toMatchObject({
      completeRowsLink: {
        href: `/app?table=${tableId}&workspace=workspace-1&view=00000000-0000-4000-8000-000000000014&search=qualified+leads`,
      },
      reason: 'selected',
      rowLinks: [
        {
          href: `/app?table=${tableId}&workspace=workspace-1&view=00000000-0000-4000-8000-000000000014&search=qualified+leads&row=${rows[0]?.rowId}`,
        },
        expect.any(Object),
        expect.any(Object),
        expect.any(Object),
        expect.any(Object),
      ],
    });
  });

  it('includes an omitted-trigger reason in the route accessibility label', () => {
    const note =
      'Sample rows were not loaded because the 20-row simulation budget was exhausted.';
    const overlay = workflowSimulationToCanvasOverlay(
      {
        routes: {
          '00000000-0000-4000-8000-000000000101': {
            active: false,
            note,
            reason: 'indeterminate',
            rowCount: null,
            rows: [],
          },
        },
        steps: {},
      },
      'workspace-1'
    );
    const decorated = decorateWorkflowCanvas(
      workflowDraftToCanvas(draft()),
      [],
      overlay
    );

    expect(decorated.edges[0]?.ariaLabel).toContain(note);
    expect(decorated.edges[0]?.ariaLabel).not.toContain('inactive');
  });

  it('validates typed synthetic fixtures with bounded accessible errors', () => {
    const numberKey = workflowSyntheticFixtureKey(filterId, rowId);
    const valid = validateWorkflowSyntheticFixtureDrafts({
      [numberKey]: {
        draft: '42',
        nodeId: filterId,
        rowId,
        valueType: 'number',
      },
    });
    expect(valid).toEqual({
      errors: {},
      outputs: {
        [filterId]: { [rowId]: { type: 'number', value: 42 } },
      },
    });

    const invalid = validateWorkflowSyntheticFixtureDrafts({
      [numberKey]: {
        draft: '{"nested":',
        nodeId: filterId,
        rowId,
        valueType: 'json',
      },
    });
    expect(invalid.outputs).toEqual({});
    expect(invalid.errors[numberKey]).toBe('Enter valid JSON.');
  });

  it('caps transient synthetic fixtures at 20 and lets users clear them', () => {
    let drafts = {};
    for (let index = 0; index < 20; index += 1) {
      const row = `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
      const updated = updateWorkflowSyntheticFixtureDrafts(drafts, {
        draft: String(index),
        kind: 'set',
        nodeId: filterId,
        rowId: row,
        valueType: 'number',
      });
      expect(updated.error).toBeUndefined();
      drafts = updated.drafts;
    }
    const rejected = updateWorkflowSyntheticFixtureDrafts(drafts, {
      draft: '21',
      kind: 'set',
      nodeId: filterId,
      rowId: '00000000-0000-4000-8000-000000000099',
      valueType: 'number',
    });
    expect(rejected.error).toContain('20 synthetic outputs');
    expect(Object.keys(rejected.drafts)).toHaveLength(20);

    const cleared = updateWorkflowSyntheticFixtureDrafts(drafts, {
      kind: 'clear',
      nodeId: filterId,
      rowId: '00000000-0000-4000-8000-000000000000',
    });
    expect(Object.keys(cleared.drafts)).toHaveLength(19);
  });

  it('keeps synthetic fixtures out of the portable graph', () => {
    const canvas = workflowDraftToCanvas(draft());
    const fixtureDrafts = updateWorkflowSyntheticFixtureDrafts(
      {},
      {
        draft: 'synthetic-only-value',
        kind: 'set',
        nodeId: filterId,
        rowId,
        valueType: 'text',
      }
    ).drafts;

    expect(
      JSON.stringify(
        workflowCanvasToDraft(canvas.nodes, canvas.edges, canvas.viewport)
      )
    ).not.toContain('synthetic-only-value');
    expect(fixtureDrafts).not.toEqual({});
  });

  it('invalidates simulation identity for every selection, provenance, and fixture change', () => {
    const trigger = {
      provenance: {
        graphIdentity: 'graph-1',
        searchQuery: null as string | null,
        tableId,
        triggerNodeId: triggerId,
        viewId: null as string | null,
      },
      rows: [{ id: 'row-1' }, { id: 'row-2' }],
      status: 'loaded' as const,
    };
    const identity = (
      selectedRows: ReadonlySet<string>,
      current: WorkflowSampleSelection['triggers'][string] = trigger
    ) =>
      workflowSampleSelectionIdentity({
        selectedRows,
        triggers: { [triggerId]: current },
      });

    const oneSelected = new Set(['row-1']);
    const bothSelected = new Set(['row-1', 'row-2']);
    expect(
      identity(
        updateWorkflowSampleSelection(oneSelected, {
          kind: 'add',
          rowKey: 'row-2',
        })
      )
    ).not.toBe(identity(oneSelected));
    expect(
      identity(
        updateWorkflowSampleSelection(bothSelected, {
          kind: 'remove',
          rowKey: 'row-2',
        })
      )
    ).not.toBe(identity(bothSelected));
    expect(
      identity(
        updateWorkflowSampleSelection(oneSelected, {
          kind: 'toggle',
          rowKey: 'row-1',
        })
      )
    ).not.toBe(identity(oneSelected));
    expect(
      identity(
        updateWorkflowSampleSelection(oneSelected, {
          kind: 'select_all',
          rowKeys: ['row-1', 'row-2'],
        })
      )
    ).not.toBe(identity(oneSelected));
    expect(
      identity(oneSelected, {
        ...trigger,
        provenance: { ...trigger.provenance, searchQuery: 'new search' },
      })
    ).not.toBe(identity(oneSelected));
    expect(
      identity(oneSelected, { ...trigger, status: 'budget_exhausted' })
    ).not.toBe(identity(oneSelected));

    const fixtures = updateWorkflowSyntheticFixtureDrafts(
      {},
      {
        draft: 'first',
        kind: 'set',
        nodeId: filterId,
        rowId,
        valueType: 'text',
      }
    ).drafts;
    const changedFixtures = updateWorkflowSyntheticFixtureDrafts(fixtures, {
      draft: 'second',
      kind: 'set',
      nodeId: filterId,
      rowId,
      valueType: 'text',
    }).drafts;
    expect(
      workflowSampleSelectionIdentity(
        { selectedRows: oneSelected, triggers: { [triggerId]: trigger } },
        fixtures
      )
    ).not.toBe(
      workflowSampleSelectionIdentity(
        { selectedRows: oneSelected, triggers: { [triggerId]: trigger } },
        changedFixtures
      )
    );
  });

  it('gives the most recently selected simulation or durable run explicit precedence', () => {
    const durableOverlay = { routes: {}, steps: {} };
    const simulationOverlay = { routes: {}, steps: {} };

    expect(
      selectWorkflowCanvasOverlay({
        durableOverlay,
        selectionRevision: 1,
        simulation: {
          overlay: simulationOverlay,
          selectionRevision: 1,
        },
      })
    ).toBe(simulationOverlay);
    expect(
      selectWorkflowCanvasOverlay({
        durableOverlay,
        selectionRevision: 2,
        simulation: {
          overlay: simulationOverlay,
          selectionRevision: 1,
        },
      })
    ).toBe(durableOverlay);
  });

  it('keeps a simulation selected when the initial run-history response arrives late', () => {
    const simulationOverlay = { routes: {}, steps: {} };
    const selectionRevision = 4;

    expect(
      selectWorkflowRunAfterHistoryResponse({
        currentRunId: undefined,
        currentSelectionRevision: selectionRevision,
        pageRunIds: ['run-1'],
        requestSelectionRevision: selectionRevision,
      })
    ).toBe('run-1');
    expect(
      selectWorkflowCanvasOverlay({
        durableOverlay: { routes: {}, steps: {} },
        selectionRevision,
        simulation: {
          overlay: simulationOverlay,
          selectionRevision,
        },
      })
    ).toBe(simulationOverlay);
  });

  it('keeps an explicit run selected after a run-history request starts', () => {
    expect(
      selectWorkflowRunAfterHistoryResponse({
        currentRunId: 'run-2',
        currentSelectionRevision: 5,
        pageRunIds: ['run-1'],
        requestSelectionRevision: 4,
      })
    ).toBe('run-2');
    expect(
      mergeWorkflowRunsAfterHistoryResponse({
        currentRunId: 'run-2',
        currentRuns: [{ id: 'run-2' }],
        currentSelectionRevision: 5,
        pageRuns: [{ id: 'run-1' }],
        requestSelectionRevision: 4,
      })
    ).toEqual([{ id: 'run-1' }, { id: 'run-2' }]);
  });

  it('does not decorate a run from another graph digest', () => {
    expect(
      workflowRunToCanvasOverlay(
        workflowDraftToCanvas(draft()),
        {
          errorCode: null,
          errorMessage: null,
          graphDigest: 'old',
          id: 'run-1',
          status: 'succeeded',
          steps: [],
          workflowId: 'workflow-1',
          workflowVersion: 1,
          workspaceId: 'workspace-1',
        },
        {
          graphDigest: 'current',
          workflowId: 'workflow-1',
          workflowVersion: 1,
        }
      )
    ).toEqual({ kind: 'mismatch' });
  });

  it('shows a legacy succeeded step with an unprojectable output summary as unknown', () => {
    const canvas = workflowDraftToCanvas(draft());
    const run = durableRun('succeeded');
    const [legacyStep] = run.steps;
    if (!legacyStep) throw new Error('Expected a durable step fixture.');
    legacyStep.outputSummary = [];
    const adapted = workflowRunToCanvasOverlay(canvas, run, durableBinding);

    expect(adapted.kind).toBe('overlay');
    if (adapted.kind !== 'overlay') throw new Error('Expected an overlay.');
    expect(
      adapted.routes['00000000-0000-4000-8000-000000000102']
    ).toMatchObject({
      active: false,
      reason: 'indeterminate',
      rowCount: null,
      status: 'unknown',
    });
    expect(adapted.steps[filterId]).toMatchObject({
      rowCount: null,
      status: 'unknown',
    });
    expect(adapted.steps[destinationId]).toMatchObject({ rowCount: null });
  });

  it('keeps a real empty durable summary as zero and no-match', () => {
    const adapted = workflowRunToCanvasOverlay(
      workflowDraftToCanvas(draft()),
      durableRun('succeeded'),
      durableBinding
    );

    expect(adapted.kind).toBe('overlay');
    if (adapted.kind !== 'overlay') throw new Error('Expected an overlay.');
    expect(
      adapted.routes['00000000-0000-4000-8000-000000000102']
    ).toMatchObject({
      active: false,
      reason: 'no_match',
      rowCount: 0,
      status: 'inactive',
    });
    expect(adapted.steps[filterId]).toMatchObject({
      rowCount: 0,
      status: 'succeeded',
    });
  });

  it.each(['blocked', 'ready', 'running'])(
    'shows a zero-row route from a %s source step as pending',
    (sourceStatus) => {
      const canvas = workflowDraftToCanvas(draft());
      const adapted = workflowRunToCanvasOverlay(
        canvas,
        durableRun(sourceStatus),
        durableBinding
      );
      expect(adapted.kind).toBe('overlay');
      if (adapted.kind !== 'overlay') throw new Error('Expected an overlay.');
      expect(
        adapted.routes['00000000-0000-4000-8000-000000000102']
      ).toMatchObject({ active: false, reason: 'pending', status: 'pending' });
      expect(
        decorateWorkflowCanvas(canvas, [], adapted).edges[1]?.ariaLabel
      ).toContain(
        'pending. This route is pending while the source step is not terminal.'
      );
    }
  );

  it.each([
    ['succeeded', 'no_match', 'inactive'],
    ['skipped', 'upstream_inactive', 'skipped'],
    ['cancelled', 'upstream_inactive', 'skipped'],
  ])(
    'reserves inactive and skipped for terminal source state %s',
    (sourceStatus, reason, status) => {
      const adapted = workflowRunToCanvasOverlay(
        workflowDraftToCanvas(draft()),
        durableRun(sourceStatus),
        durableBinding
      );
      expect(adapted.kind).toBe('overlay');
      if (adapted.kind !== 'overlay') throw new Error('Expected an overlay.');
      expect(
        adapted.routes['00000000-0000-4000-8000-000000000102']
      ).toMatchObject({ active: false, reason, status });
    }
  );

  it('does not decorate the same graph from another workflow or version', () => {
    const run = {
      errorCode: null,
      errorMessage: null,
      graphDigest: 'same',
      id: 'run-1',
      status: 'succeeded',
      steps: [],
      workflowId: 'workflow-2',
      workflowVersion: 1,
      workspaceId: 'workspace-1',
    };
    const canvas = workflowDraftToCanvas(draft());

    expect(
      workflowRunToCanvasOverlay(canvas, run, {
        graphDigest: 'same',
        workflowId: 'workflow-1',
        workflowVersion: 1,
      })
    ).toEqual({ kind: 'mismatch' });
    expect(
      workflowRunToCanvasOverlay(canvas, run, {
        graphDigest: 'same',
        workflowId: 'workflow-2',
        workflowVersion: 2,
      })
    ).toEqual({ kind: 'mismatch' });
  });

  it('maps validation to invalid branch handles and edges', () => {
    const canvas = workflowDraftToCanvas(draft());
    const decorated = decorateWorkflowCanvas(canvas, [
      {
        code: 'unconnected_branch',
        message: 'Rejected output is not connected.',
        nodeId: filterId,
        outputHandle: 'rejected',
        severity: 'warning',
      },
      {
        code: 'path_without_destination',
        edgeId: canvas.edges[1]!.id,
        message: 'A connected workflow path does not reach a destination.',
        severity: 'error',
      },
    ]);
    expect(decorated.nodes[1]?.data.diagnostics).toHaveLength(1);
    expect(decorated.edges[1]?.data?.diagnostics).toHaveLength(1);
  });

  it('builds stable focused-row, graph, port, and run labels', () => {
    expect(workflowPortAriaLabel('Qualified?', 'Rejected', 'output')).toBe(
      'Qualified? rejected output'
    );
    expect(workflowRowHref('workspace-1', { rowId, tableId })).toBe(
      `/app?table=${tableId}&workspace=workspace-1&row=${rowId}`
    );
    const canvas = workflowDraftToCanvas(draft());
    const graph = workflowCanvasToDraft(
      canvas.nodes,
      canvas.edges,
      canvas.viewport
    );
    expect(
      workflowGraphIdentity({
        ...graph,
        viewport: { x: 999, y: 999, zoom: 2 },
      })
    ).toBe(workflowGraphIdentity(graph));
    expect(
      workflowGraphIdentity({
        ...graph,
        nodes: graph.nodes.map((node) =>
          node.kind === 'trigger.table_rows'
            ? {
                ...node,
                configuration: {
                  ...node.configuration,
                  searchQuery: 'new search',
                },
              }
            : node
        ),
      })
    ).not.toBe(workflowGraphIdentity(graph));
    expect(
      workflowRunAccessibleLabel({
        createdAt: '2030-01-01T12:00:00.000Z',
        id: 'run-123456789',
        status: 'succeeded',
        workflowVersion: 3,
      })
    ).toBe(
      'Show run v3, succeeded, 2030-01-01T12:00:00.000Z, run-1234 on canvas'
    );
  });
});
