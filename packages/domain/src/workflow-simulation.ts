import { shouldSelectCellForBulkRun } from './bulk-run-policy';
import {
  cellValueSchema,
  parseEditableCellDraft,
  type CellValue,
  type CellValueType,
  type EditableInputValueType,
} from './cell-values';
import {
  collectFormulaColumnIds,
  evaluateFormula,
  FormulaDefinitionError,
  orderFormulaDependencyGraph,
  type FormulaColumnConfiguration,
} from './formulas';
import {
  isGridViewFilterGroup,
  matchesGridViewFilterTree,
  type GridViewFilterCellStatus,
  type GridViewFilterGroup,
  type GridViewFilterNode,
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

/** Maximum number of synthetic node outputs accepted by one local simulation. */
export const MAXIMUM_WORKFLOW_SIMULATION_FIXTURES = 20;

/** Maximum UTF-8 size of one synthetic output draft. */
export const MAXIMUM_WORKFLOW_SIMULATION_FIXTURE_BYTES = 16 * 1_024;

/** Maximum nesting depth of one synthetic JSON output. */
export const MAXIMUM_WORKFLOW_SIMULATION_JSON_DEPTH = 8;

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

/** Synthetic cell values keyed first by enrichment node ID, then row ID. */
export type WorkflowSimulationNodeOutputs = Readonly<
  Record<string, Readonly<Record<string, CellValue | undefined>> | undefined>
>;

/** Safe formula definition used only while simulating sample rows. */
export interface WorkflowSimulationFormulaColumn {
  /** Portable formula column ID. */
  readonly columnId: string;
  /** Validated formula configuration used by runtime recomputation. */
  readonly configuration: FormulaColumnConfiguration;
  /** Portable table ID that owns the formula. */
  readonly tableId: string;
  /** Declared non-empty result type. */
  readonly valueType: Exclude<CellValueType, 'empty'>;
}

export type WorkflowSimulationOmittedTriggerReason =
  'budget_exhausted' | 'load_failed' | 'not_selected';

/** Input for deterministic local workflow simulation. */
export interface SimulateWorkflowGraphInput {
  /** Formula definitions available to transient sample-row recomputation. */
  readonly formulaColumns?: readonly WorkflowSimulationFormulaColumn[];
  /** Structurally valid portable workflow draft to compile and simulate. */
  readonly graph: WorkflowDraftGraph;
  /** Triggers whose input is unknown because no representative sample was available. */
  readonly omittedTriggerReasons?: Readonly<
    Record<string, WorkflowSimulationOmittedTriggerReason | undefined>
  >;
  /** Selected sample rows keyed by trigger node ID. */
  readonly rowsByTriggerId: Readonly<
    Record<string, readonly WorkflowSimulationRow[] | undefined>
  >;
  /** Transient synthetic enrichment outputs keyed by node and row. */
  readonly syntheticNodeOutputs?: WorkflowSimulationNodeOutputs;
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
  /** Optional explanation when the route cannot be determined. */
  readonly note?: string;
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
 * Parses one bounded synthetic output draft into a portable cell value.
 *
 * @throws {TypeError} When the draft exceeds the size or JSON depth limit.
 */
export function parseWorkflowSimulationFixtureDraft(
  valueType: EditableInputValueType,
  draft: string
): CellValue {
  if (utf8ByteLength(draft) > MAXIMUM_WORKFLOW_SIMULATION_FIXTURE_BYTES) {
    throw new TypeError('Synthetic output cannot exceed 16 KiB.');
  }
  return parseWorkflowSimulationFixtureValue(
    parseEditableCellDraft(valueType, draft)
  );
}

/**
 * Simulates a publishable workflow with selected rows and no external effects.
 *
 * @throws {RangeError} When more than 20 rows or synthetic fixtures are supplied.
 * @throws {ZodError} When the graph or a synthetic output is malformed.
 */
export function simulateWorkflowGraph({
  formulaColumns = [],
  graph,
  omittedTriggerReasons = {},
  rowsByTriggerId,
  syntheticNodeOutputs = {},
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
  const parsedSyntheticNodeOutputs =
    parseSyntheticNodeOutputs(syntheticNodeOutputs);

  const plan = compileWorkflowGraph(graph);
  const steps: Record<string, WorkflowSimulationStepResult> = {};
  const routes: Record<string, WorkflowSimulationRouteResult> = {};
  const resultsByRouteId = new Map<string, SimulatedRouteResult>();

  for (const step of plan.steps) {
    const input = workflowStepInput(
      step,
      omittedTriggerReasons,
      rowsByTriggerId,
      resultsByRouteId
    );
    const output = simulateWorkflowStep(
      step,
      input,
      parsedSyntheticNodeOutputs[step.stepId],
      formulaColumns
    );
    steps[step.stepId] = output.result;
    for (const route of step.outboundRoutes) {
      const result = routeResult(route, output);
      resultsByRouteId.set(route.edgeId, result);
      const { simulatedRows: _simulatedRows, ...publicResult } = result;
      routes[route.edgeId] = publicResult;
    }
  }

  return { routes, steps };
}

type SimulatedRow = Readonly<{
  row: WorkflowSimulationRow;
  unknownColumnIds: ReadonlySet<string>;
}>;

type SimulatedStepInput =
  | Readonly<{ kind: 'indeterminate'; note: string }>
  | Readonly<{ kind: 'rows'; rows: readonly SimulatedRow[] }>
  | Readonly<{ kind: 'upstream_inactive' }>;

type SimulatedStepOutput = Readonly<{
  matched: readonly SimulatedRow[];
  rejected: readonly SimulatedRow[];
  result: WorkflowSimulationStepResult;
  routeReason?: 'indeterminate' | 'upstream_inactive';
  rows: readonly SimulatedRow[];
}>;

type SimulatedRouteResult = WorkflowSimulationRouteResult &
  Readonly<{ simulatedRows: readonly SimulatedRow[] }>;

function workflowStepInput(
  step: CompiledWorkflowStep,
  omittedTriggerReasons: NonNullable<
    SimulateWorkflowGraphInput['omittedTriggerReasons']
  >,
  rowsByTriggerId: SimulateWorkflowGraphInput['rowsByTriggerId'],
  resultsByRouteId: ReadonlyMap<string, SimulatedRouteResult>
): SimulatedStepInput {
  if (step.kind === 'trigger.table_rows') {
    const omittedReason = omittedTriggerReasons[step.stepId];
    if (omittedReason) {
      return {
        kind: 'indeterminate',
        note: omittedTriggerNote(omittedReason),
      };
    }
    return {
      kind: 'rows',
      rows: (rowsByTriggerId[step.stepId] ?? []).map((row) => ({
        row,
        unknownColumnIds: new Set<string>(),
      })),
    };
  }
  const inboundRoute = step.inboundRoutes[0];
  const inbound = inboundRoute
    ? resultsByRouteId.get(inboundRoute.edgeId)
    : undefined;
  if (!inbound || inbound.reason === 'upstream_inactive') {
    return { kind: 'upstream_inactive' };
  }
  if (inbound.reason === 'indeterminate') {
    return {
      kind: 'indeterminate',
      note:
        inbound.note ??
        'Cannot determine this step because an upstream result is unknown.',
    };
  }
  return { kind: 'rows', rows: inbound.simulatedRows };
}

function simulateWorkflowStep(
  step: CompiledWorkflowStep,
  input: SimulatedStepInput,
  syntheticOutputs: Readonly<Record<string, CellValue | undefined>> | undefined,
  formulaColumns: readonly WorkflowSimulationFormulaColumn[]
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
    return indeterminateStep(input.note);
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
    const matched: SimulatedRow[] = [];
    const rejected: SimulatedRow[] = [];
    let unresolved = false;
    for (const row of input.rows) {
      const outcome = evaluateFilterTree(step.configuration.filterTree, row);
      if (outcome === 'unknown') unresolved = true;
      else (outcome ? matched : rejected).push(row);
    }
    return unresolved
      ? {
          matched: [],
          rejected: [],
          result: {
            attempt: 0,
            note: 'Synthetic enrichment output is required to resolve this filter.',
            rowCount: null,
            status: 'indeterminate',
          },
          routeReason: 'indeterminate',
          rows: [],
        }
      : {
          matched,
          rejected,
          result: succeededWorkflowStepResult(input.rows.length),
          rows: [],
        };
  }

  if (step.kind === 'action.enrich_column') {
    const configuration = step.configuration;
    if (!('columnId' in configuration) || !('mode' in configuration)) {
      throw new Error('A compiled enrichment step has invalid configuration.');
    }
    const { columnId, mode } = configuration;
    let executedRowCount = 0;
    let missingOutput = false;
    const rows = input.rows.map((simulatedRow) => {
      const cell = simulatedRow.row.cells[columnId];
      if (!shouldSelectCellForBulkRun(cell?.status ?? null, mode)) {
        return simulatedRow;
      }
      executedRowCount += 1;
      const value = syntheticOutputs?.[simulatedRow.row.rowId];
      const unknownColumnIds = new Set(simulatedRow.unknownColumnIds);
      if (value === undefined) {
        missingOutput = true;
        unknownColumnIds.add(columnId);
        return recomputeAffectedFormulaColumns(
          { ...simulatedRow, unknownColumnIds },
          columnId,
          formulaColumns
        );
      }
      unknownColumnIds.delete(columnId);
      return recomputeAffectedFormulaColumns(
        {
          row: {
            ...simulatedRow.row,
            cells: {
              ...simulatedRow.row.cells,
              [columnId]: { status: 'succeeded' as const, value },
            },
          },
          unknownColumnIds,
        },
        columnId,
        formulaColumns
      );
    });
    return {
      matched: [],
      rejected: [],
      result: missingOutput
        ? {
            attempt: 0,
            note: 'Synthetic enrichment output is missing for one or more rows.',
            rowCount: null,
            status: 'indeterminate',
          }
        : succeededWorkflowStepResult(
            input.rows.length,
            executedRowCount === 0
              ? 'No cells required enrichment; existing values were preserved.'
              : 'Used synthetic enrichment output; provider was not called.'
          ),
      rows,
    };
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

function recomputeAffectedFormulaColumns(
  simulatedRow: SimulatedRow,
  changedColumnId: string,
  formulaColumns: readonly WorkflowSimulationFormulaColumn[]
): SimulatedRow {
  const formulas = formulaColumns.filter(
    (formula) => formula.tableId === simulatedRow.row.tableId
  );
  if (formulas.length === 0) return simulatedRow;

  const dependencies = formulas.flatMap((formula) =>
    collectFormulaColumnIds(formula.configuration.expression).map(
      (dependsOnColumnId) => ({
        columnId: formula.columnId,
        dependsOnColumnId,
      })
    )
  );
  const dependents = new Map<string, string[]>();
  for (const dependency of dependencies) {
    const current = dependents.get(dependency.dependsOnColumnId) ?? [];
    current.push(dependency.columnId);
    dependents.set(dependency.dependsOnColumnId, current);
  }

  const reachable = new Set<string>();
  const queue = [changedColumnId];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const sourceColumnId = queue[cursor];
    if (!sourceColumnId) continue;
    for (const dependent of dependents.get(sourceColumnId) ?? []) {
      if (reachable.has(dependent)) continue;
      reachable.add(dependent);
      queue.push(dependent);
    }
  }
  if (reachable.size === 0) return simulatedRow;

  const formulaById = new Map(
    formulas.map((formula) => [formula.columnId, formula])
  );
  const ordered = orderFormulaDependencyGraph([...reachable], dependencies);
  const cells = { ...simulatedRow.row.cells };
  const values = new Map<string, CellValue>();
  for (const [columnId, cell] of Object.entries(cells)) {
    if (cell) values.set(columnId, cell.value);
  }
  const unknownColumnIds = new Set(simulatedRow.unknownColumnIds);

  for (const formulaId of ordered) {
    const formula = formulaById.get(formulaId);
    if (!formula) continue;
    const sourceColumnIds = collectFormulaColumnIds(
      formula.configuration.expression
    );
    if (sourceColumnIds.some((columnId) => unknownColumnIds.has(columnId))) {
      unknownColumnIds.add(formulaId);
      continue;
    }

    const value = evaluateFormula(formula.configuration.expression, values);
    if (value.type !== 'empty' && value.type !== formula.valueType) {
      throw new FormulaDefinitionError(
        `Formula column ${formula.columnId} produced ${value.type}, expected ${formula.valueType}.`
      );
    }
    values.set(formulaId, value);
    unknownColumnIds.delete(formulaId);
    if (cells[formulaId] || value.type !== 'empty') {
      cells[formulaId] = { status: 'succeeded', value };
    }
  }

  return {
    row: { ...simulatedRow.row, cells },
    unknownColumnIds,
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
): SimulatedRouteResult {
  if (output.routeReason) {
    return {
      active: false,
      ...(output.result.note ? { note: output.result.note } : {}),
      reason: output.routeReason,
      rowCount: output.routeReason === 'indeterminate' ? null : 0,
      rows: [],
      simulatedRows: [],
    };
  }
  const simulatedRows = outputRowsForRoute(route, output);
  return {
    active: simulatedRows.length > 0,
    reason: simulatedRows.length > 0 ? 'selected' : 'no_match',
    rowCount: simulatedRows.length,
    rows: simulatedRows.map(({ row }) => row),
    simulatedRows,
  };
}

function omittedTriggerNote(
  reason: WorkflowSimulationOmittedTriggerReason
): string {
  if (reason === 'budget_exhausted') {
    return 'Sample rows were not loaded because the 20-row simulation budget was exhausted.';
  }
  if (reason === 'load_failed') {
    return 'Sample rows could not be loaded for this trigger.';
  }
  return 'No loaded sample rows were selected for this trigger.';
}

function outputRowsForRoute(
  route: CompiledWorkflowRoute,
  output: SimulatedStepOutput
): readonly SimulatedRow[] {
  if (route.sourceHandle === 'matched') return output.matched;
  if (route.sourceHandle === 'rejected') return output.rejected;
  return output.rows;
}

function evaluateFilterTree(
  filterTree: GridViewFilterGroup,
  row: SimulatedRow
): boolean | 'unknown' {
  if (filterTree.children.length === 0) return true;
  const outcomes = filterTree.children.map((child) =>
    evaluateFilterNode(child, row)
  );
  if (filterTree.combinator === 'and') {
    if (outcomes.includes(false)) return false;
    return outcomes.includes('unknown') ? 'unknown' : true;
  }
  if (outcomes.includes(true)) return true;
  return outcomes.includes('unknown') ? 'unknown' : false;
}

function evaluateFilterNode(
  node: GridViewFilterNode,
  row: SimulatedRow
): boolean | 'unknown' {
  if (isGridViewFilterGroup(node)) return evaluateFilterTree(node, row);
  if (row.unknownColumnIds.has(node.columnId)) return 'unknown';
  return matchesGridViewFilterTree(
    { children: [node], combinator: 'and' },
    row.row.cells
  );
}

function parseSyntheticNodeOutputs(
  outputs: WorkflowSimulationNodeOutputs
): WorkflowSimulationNodeOutputs {
  const fixtures = Object.values(outputs).flatMap((rows) =>
    Object.entries(rows ?? {}).filter((entry) => entry[1] !== undefined)
  );
  if (fixtures.length > MAXIMUM_WORKFLOW_SIMULATION_FIXTURES) {
    throw new RangeError(
      `A workflow simulation cannot include more than ${MAXIMUM_WORKFLOW_SIMULATION_FIXTURES} synthetic fixtures.`
    );
  }
  return Object.fromEntries(
    Object.entries(outputs).map(([nodeId, rows]) => [
      nodeId,
      Object.fromEntries(
        Object.entries(rows ?? {}).map(([rowId, value]) => [
          rowId,
          value === undefined
            ? undefined
            : parseWorkflowSimulationFixtureValue(value),
        ])
      ),
    ])
  );
}

function parseWorkflowSimulationFixtureValue(value: unknown): CellValue {
  const parsed = cellValueSchema.parse(value);
  const serialized =
    parsed.type === 'json'
      ? JSON.stringify(parsed.value)
      : parsed.type === 'empty'
        ? ''
        : String(parsed.value);
  if (utf8ByteLength(serialized) > MAXIMUM_WORKFLOW_SIMULATION_FIXTURE_BYTES) {
    throw new TypeError('Synthetic output cannot exceed 16 KiB.');
  }
  if (
    parsed.type === 'json' &&
    jsonDepth(parsed.value) > MAXIMUM_WORKFLOW_SIMULATION_JSON_DEPTH
  ) {
    throw new TypeError(
      `Synthetic JSON output cannot be deeper than ${MAXIMUM_WORKFLOW_SIMULATION_JSON_DEPTH} levels.`
    );
  }
  return parsed;
}

function jsonDepth(value: unknown): number {
  if (value === null || typeof value !== 'object') return 0;
  const children = Array.isArray(value) ? value : Object.values(value);
  return (
    1 + children.reduce((depth, child) => Math.max(depth, jsonDepth(child)), 0)
  );
}

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0;
    bytes +=
      codePoint <= 0x7f
        ? 1
        : codePoint <= 0x7ff
          ? 2
          : codePoint <= 0xffff
            ? 3
            : 4;
  }
  return bytes;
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
