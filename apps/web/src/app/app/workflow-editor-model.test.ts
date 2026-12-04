import { describe, expect, it } from 'vitest';
import {
  canConnectWorkflowNodes,
  decorateWorkflowCanvas,
  workflowCanvasToDraft,
  workflowDraftToCanvas,
  workflowPortAriaLabel,
  workflowRowHref,
  workflowRunToCanvasOverlay,
} from './workflow-editor-model';

const triggerId = '00000000-0000-4000-8000-000000000001';
const filterId = '00000000-0000-4000-8000-000000000002';
const destinationId = '00000000-0000-4000-8000-000000000003';
const rejectedDestinationId = '00000000-0000-4000-8000-000000000004';
const tableId = '00000000-0000-4000-8000-000000000011';
const rowId = '00000000-0000-4000-8000-000000000021';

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
        workspaceId: 'workspace-1',
      },
      'same'
    );
    expect(adapted.kind).toBe('overlay');
    if (adapted.kind !== 'overlay') throw new Error('Expected an overlay.');
    const decorated = decorateWorkflowCanvas(canvas, [], adapted);
    expect(decorated.edges[1]).toMatchObject({
      ariaLabel:
        'Qualified? matched branch to Send matched. 3 rows. succeeded. Attempt 2.',
      data: {
        overlay: {
          attempt: 2,
          rowCount: 3,
          rowLinks: [
            {
              href: `/app?row=${rowId}&table=${tableId}&workspace=workspace-1`,
              label: 'Open row 1',
            },
          ],
          status: 'succeeded',
        },
      },
    });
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
          workspaceId: 'workspace-1',
        },
        'current'
      )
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

  it('builds stable focused-row and handle labels', () => {
    expect(workflowPortAriaLabel('Qualified?', 'Rejected', 'output')).toBe(
      'Qualified? rejected output'
    );
    expect(workflowRowHref('workspace-1', { rowId, tableId })).toBe(
      `/app?row=${rowId}&table=${tableId}&workspace=workspace-1`
    );
  });
});
