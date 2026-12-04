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
  /** Portable table ID. */
  readonly tableId: string;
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
  /** Attempt number; executed steps use one and skipped steps use zero. */
  readonly attempt: 0 | 1;
  /** Optional explanation of simulated behavior. */
  readonly note?: string;
  /** Number of rows processed by the step. */
  readonly rowCount: number;
  /** Final simulated state. */
  readonly status: 'skipped' | 'succeeded';
}

/** Transient result for one simulated workflow route. */
export interface WorkflowSimulationRouteResult {
  /** Whether at least one row used the route. */
  readonly active: boolean;
  /** Number of rows that used the route. */
  readonly rowCount: number;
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
  const rowsByRouteId = new Map<string, readonly WorkflowSimulationRow[]>();

  for (const step of plan.steps) {
    const inputRows = workflowStepInputRows(
      step,
      rowsByTriggerId,
      rowsByRouteId
    );
    const outputs = simulateWorkflowStep(step, inputRows);
    steps[step.stepId] = outputs.result;
    for (const route of step.outboundRoutes) {
      const rows = outputRowsForRoute(route, outputs);
      rowsByRouteId.set(route.edgeId, rows);
      routes[route.edgeId] = {
        active: rows.length > 0,
        rowCount: rows.length,
        rows,
      };
    }
  }

  return { routes, steps };
}

type SimulatedStepOutput = Readonly<{
  matched: readonly WorkflowSimulationRow[];
  rejected: readonly WorkflowSimulationRow[];
  result: WorkflowSimulationStepResult;
  rows: readonly WorkflowSimulationRow[];
}>;

function workflowStepInputRows(
  step: CompiledWorkflowStep,
  rowsByTriggerId: SimulateWorkflowGraphInput['rowsByTriggerId'],
  rowsByRouteId: ReadonlyMap<string, readonly WorkflowSimulationRow[]>
): readonly WorkflowSimulationRow[] {
  if (step.kind === 'trigger.table_rows') {
    return rowsByTriggerId[step.stepId] ?? [];
  }
  const inboundRoute = step.inboundRoutes[0];
  return inboundRoute ? (rowsByRouteId.get(inboundRoute.edgeId) ?? []) : [];
}

function simulateWorkflowStep(
  step: CompiledWorkflowStep,
  inputRows: readonly WorkflowSimulationRow[]
): SimulatedStepOutput {
  if (step.kind !== 'trigger.table_rows' && inputRows.length === 0) {
    return {
      matched: [],
      rejected: [],
      result: {
        attempt: 0,
        rowCount: 0,
        status: skippedWorkflowStepStatus(),
      },
      rows: [],
    };
  }

  if (step.kind === 'logic.filter') {
    if (!('filterTree' in step.configuration)) {
      throw new Error('A compiled filter step has invalid configuration.');
    }
    const matched: WorkflowSimulationRow[] = [];
    const rejected: WorkflowSimulationRow[] = [];
    for (const row of inputRows) {
      (matchesGridViewFilterTree(step.configuration.filterTree, row.cells)
        ? matched
        : rejected
      ).push(row);
    }
    return {
      matched,
      rejected,
      result: succeededWorkflowStepResult(inputRows.length),
      rows: [],
    };
  }

  const note =
    step.kind === 'action.enrich_column'
      ? 'Simulated; provider not called.'
      : step.kind === 'destination.write_table'
        ? 'Simulated; rows not written.'
        : step.kind === 'destination.send_webhook'
          ? 'Simulated; webhook not called.'
          : undefined;
  return {
    matched: [],
    rejected: [],
    result: succeededWorkflowStepResult(inputRows.length, note),
    rows: inputRows,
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
