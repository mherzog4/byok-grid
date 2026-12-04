import type { CellValue } from './cell-values';
import {
  matchesGridViewFilterTree,
  type GridViewFilterCellStatus,
} from './grid-view-policy';
import {
  compileWorkflowGraph,
  type CompiledWorkflowRoute,
  type CompiledWorkflowStep,
} from './workflow-compiler';
import type { WorkflowDraftGraph } from './workflow-policy';
import {
  transitionWorkflowStepState,
  type WorkflowStepEvent,
  type WorkflowStepState,
} from './workflow-step-transition';

/** Maximum number of selected rows accepted by one local simulation. */
export const MAXIMUM_WORKFLOW_SIMULATION_ROWS = 20;

/** Portable cell data used by local workflow simulation. */
export interface WorkflowSimulationCell {
  /** Current cell execution status used by `status_is` filters. */
  readonly status: GridViewFilterCellStatus;
  /** Current portable cell value. */
  readonly value: CellValue;
}

/** A portable table row used by local workflow simulation. */
export interface WorkflowSimulationRow {
  /** Cells keyed by portable column ID. */
  readonly cells: Readonly<Record<string, WorkflowSimulationCell | undefined>>;
  /** Portable row ID. */
  readonly rowId: string;
  /** Search context that selected the row. */
  readonly searchQuery: string | null;
  /** Portable table ID. */
  readonly tableId: string;
  /** Trigger node that selected the row. */
  readonly triggerNodeId: string;
  /** Saved-view context that selected the row. */
  readonly viewId: string | null;
}

/** Input for deterministic local workflow simulation. */
export interface SimulateWorkflowGraphInput {
  /** Structurally valid portable workflow draft to compile and simulate. */
  readonly graph: WorkflowDraftGraph;
  /** Selected sample rows keyed by trigger node ID. */
  readonly rowsByTriggerId: Readonly<
    Record<string, readonly WorkflowSimulationRow[] | undefined>
  >;
}

/** Transient result for one simulated workflow step. */
export interface WorkflowSimulationStepResult {
  /** Attempt number; executed steps use one and non-executed steps use zero. */
  readonly attempt: 0 | 1;
  /** Optional explanation of simulated behavior. */
  readonly note?: string;
  /** Number of rows processed, or null when synthetic output is required. */
  readonly rowCount: number | null;
  /** Final simulated state. */
  readonly status: 'indeterminate' | 'skipped' | 'succeeded';
}

/** Reason a simulated workflow route has its current result. */
export type WorkflowSimulationRouteReason =
  'indeterminate' | 'no_match' | 'selected' | 'upstream_inactive';

/** Transient result for one simulated workflow route. */
export interface WorkflowSimulationRouteResult {
  /** Whether at least one row used the route. */
  readonly active: boolean;
  /** Why the route has its current result. */
  readonly reason: WorkflowSimulationRouteReason;
  /** Number of rows that used the route, or null when it cannot be known. */
  readonly rowCount: number | null;
  /** Portable rows that used the route. */
  readonly rows: readonly WorkflowSimulationRow[];
}

/** Deterministic, side-effect-free workflow simulation results. */
export interface WorkflowSimulation {
  /** Route results keyed by portable edge ID. */
  readonly routes: Readonly<Record<string, WorkflowSimulationRouteResult>>;
  /** Step results keyed by portable node ID. */
  readonly steps: Readonly<Record<string, WorkflowSimulationStepResult>>;
}

/**
 * Simulates a publishable workflow with selected rows and no external effects.
 *
 * @throws {RangeError} When more than 20 rows are selected across all triggers.
 * @throws {ZodError} When the graph is not publishable.
 */
export function simulateWorkflowGraph({
  graph,
  rowsByTriggerId,
}: SimulateWorkflowGraphInput): WorkflowSimulation {
  const selectedRowCount = Object.values(rowsByTriggerId).reduce(
    (total, rows) => total + (rows?.length ?? 0),
    0
  );
  if (selectedRowCount > MAXIMUM_WORKFLOW_SIMULATION_ROWS) {
    throw new RangeError(
      `A workflow simulation cannot include more than ${MAXIMUM_WORKFLOW_SIMULATION_ROWS} rows.`
    );
  }

  const plan = compileWorkflowGraph(graph);
  const steps: Record<string, WorkflowSimulationStepResult> = {};
  const routes: Record<string, WorkflowSimulationRouteResult> = {};
  const resultsByRouteId = new Map<string, WorkflowSimulationRouteResult>();

  for (const step of plan.steps) {
    const input = workflowStepInput(step, rowsByTriggerId, resultsByRouteId);
    const output = simulateWorkflowStep(step, input);
    steps[step.stepId] = output.result;
    for (const route of step.outboundRoutes) {
      const result = routeResult(route, output);
      resultsByRouteId.set(route.edgeId, result);
      routes[route.edgeId] = result;
    }
  }

  return { routes, steps };
}

type SimulatedStepInput =
  | Readonly<{ kind: 'indeterminate' }>
  | Readonly<{ kind: 'rows'; rows: readonly WorkflowSimulationRow[] }>
  | Readonly<{ kind: 'upstream_inactive' }>;

type SimulatedStepOutput = Readonly<{
  matched: readonly WorkflowSimulationRow[];
  rejected: readonly WorkflowSimulationRow[];
  result: WorkflowSimulationStepResult;
  routeReason?: 'indeterminate' | 'upstream_inactive';
  rows: readonly WorkflowSimulationRow[];
}>;

function workflowStepInput(
  step: CompiledWorkflowStep,
  rowsByTriggerId: SimulateWorkflowGraphInput['rowsByTriggerId'],
  resultsByRouteId: ReadonlyMap<string, WorkflowSimulationRouteResult>
): SimulatedStepInput {
  if (step.kind === 'trigger.table_rows') {
    return { kind: 'rows', rows: rowsByTriggerId[step.stepId] ?? [] };
  }
  const inboundRoute = step.inboundRoutes[0];
  const inbound = inboundRoute
    ? resultsByRouteId.get(inboundRoute.edgeId)
    : undefined;
  if (!inbound || inbound.reason === 'upstream_inactive') {
    return { kind: 'upstream_inactive' };
  }
  if (inbound.reason === 'indeterminate') return { kind: 'indeterminate' };
  return { kind: 'rows', rows: inbound.rows };
}

function simulateWorkflowStep(
  step: CompiledWorkflowStep,
  input: SimulatedStepInput
): SimulatedStepOutput {
  if (input.kind === 'upstream_inactive') {
    return {
      matched: [],
      rejected: [],
      result: {
        attempt: 0,
        rowCount: 0,
        status: skippedWorkflowStepStatus(),
      },
      routeReason: 'upstream_inactive',
      rows: [],
    };
  }
  if (input.kind === 'indeterminate') {
    return indeterminateStep(
      'Cannot determine this step because an upstream synthetic output is missing.'
    );
  }
  if (step.kind !== 'trigger.table_rows' && input.rows.length === 0) {
    return {
      matched: [],
      rejected: [],
      result: {
        attempt: 0,
        rowCount: 0,
        status: skippedWorkflowStepStatus(),
      },
      routeReason: 'upstream_inactive',
      rows: [],
    };
  }

  if (step.kind === 'logic.filter') {
    if (!('filterTree' in step.configuration)) {
      throw new Error('A compiled filter step has invalid configuration.');
    }
    const matched: WorkflowSimulationRow[] = [];
    const rejected: WorkflowSimulationRow[] = [];
    for (const row of input.rows) {
      (matchesGridViewFilterTree(step.configuration.filterTree, row.cells)
        ? matched
        : rejected
      ).push(row);
    }
    return {
      matched,
      rejected,
      result: succeededWorkflowStepResult(input.rows.length),
      rows: [],
    };
  }

  if (step.kind === 'action.enrich_column') {
    return indeterminateStep(
      'Synthetic enrichment output is required to simulate downstream filters and branches.'
    );
  }

  const note =
    step.kind === 'destination.write_table'
      ? 'Simulated; rows not written.'
      : step.kind === 'destination.send_webhook'
        ? 'Simulated; webhook not called.'
        : undefined;
  return {
    matched: [],
    rejected: [],
    result: succeededWorkflowStepResult(input.rows.length, note),
    rows: input.rows,
  };
}

function indeterminateStep(note: string): SimulatedStepOutput {
  return {
    matched: [],
    rejected: [],
    result: { attempt: 0, note, rowCount: null, status: 'indeterminate' },
    routeReason: 'indeterminate',
    rows: [],
  };
}

function routeResult(
  route: CompiledWorkflowRoute,
  output: SimulatedStepOutput
): WorkflowSimulationRouteResult {
  if (output.routeReason) {
    return {
      active: false,
      reason: output.routeReason,
      rowCount: output.routeReason === 'indeterminate' ? null : 0,
      rows: [],
    };
  }
  const rows = outputRowsForRoute(route, output);
  return {
    active: rows.length > 0,
    reason: rows.length > 0 ? 'selected' : 'no_match',
    rowCount: rows.length,
    rows,
  };
}

function outputRowsForRoute(
  route: CompiledWorkflowRoute,
  output: SimulatedStepOutput
): readonly WorkflowSimulationRow[] {
  if (route.sourceHandle === 'matched') return output.matched;
  if (route.sourceHandle === 'rejected') return output.rejected;
  return output.rows;
}

function succeededWorkflowStepResult(
  rowCount: number,
  note?: string
): WorkflowSimulationStepResult {
  return note === undefined
    ? { attempt: 1, rowCount, status: succeededWorkflowStepStatus() }
    : { attempt: 1, note, rowCount, status: succeededWorkflowStepStatus() };
}

function succeededWorkflowStepStatus(): 'succeeded' {
  let state: WorkflowStepState = 'blocked';
  for (const event of ['ACTIVATE', 'CLAIM', 'COMPLETE'] as const) {
    state = transitionOrThrow(state, event);
  }
  if (state !== 'succeeded') {
    throw new Error('The simulated workflow step did not succeed.');
  }
  return state;
}

function skippedWorkflowStepStatus(): 'skipped' {
  const state = transitionOrThrow('blocked', 'SKIP');
  if (state !== 'skipped') {
    throw new Error('The simulated workflow step was not skipped.');
  }
  return state;
}

function transitionOrThrow(
  state: WorkflowStepState,
  event: WorkflowStepEvent
): WorkflowStepState {
  const next = transitionWorkflowStepState(state, event);
  if (next === null) {
    throw new Error(
      `Invalid simulated workflow step transition: ${state} + ${event}.`
    );
  }
  return next;
}
