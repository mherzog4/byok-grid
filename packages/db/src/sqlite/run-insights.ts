import {
  connectorActionColumnConfigurationSchema,
  editableCellValueSchema,
  hasWorkspacePermission,
  httpEnrichmentColumnConfigurationSchema,
  httpWaterfallColumnConfigurationSchema,
  rankWaterfallProviders,
  type CellValue,
  type RunCondition,
  type WaterfallProviderStats,
} from '@byok-table/domain';
import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { type SqliteDatabase, withSqliteWriteTransaction } from './client';
import {
  deserializeSqliteCellValue,
  serializeSqliteCellValue,
} from './cell-values';
import { recomputeDependentSqliteFormulasForRow } from './formulas';
import {
  SqliteGridAccessError,
  SqliteGridConflictError,
  SqliteGridValidationError,
} from './grid-errors';
import { recordSqliteRowMutationAndMaybeQueueSettlement } from './row-mutations';
import {
  assistantQuestions,
  cellRuns,
  cells,
  columns,
  dataTables,
  providerBudgets,
  usageLedger,
  workspaceMembers,
} from './schema';

interface TableScope {
  tableId: string;
  userId: string;
  workspaceId: string;
}

interface CellScope extends TableScope {
  columnId: string;
  rowId: string;
}

async function requireRole(
  db: Pick<SqliteDatabase, 'select'>,
  scope: TableScope,
  permission: 'data.read' | 'data.write' | 'schema.manage'
): Promise<void> {
  const [record] = await db
    .select({ role: workspaceMembers.role })
    .from(dataTables)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, dataTables.workspaceId),
        eq(workspaceMembers.userId, scope.userId)
      )
    )
    .where(
      and(
        eq(dataTables.id, scope.tableId),
        eq(dataTables.workspaceId, scope.workspaceId),
        isNull(dataTables.archivedAt)
      )
    )
    .limit(1);
  // Every member may read; writes need the domain permission.
  if (
    !record ||
    (permission !== 'data.read' &&
      !hasWorkspacePermission(record.role, permission))
  ) {
    throw new SqliteGridAccessError('The table is not accessible.');
  }
}

// ---------------------------------------------------------------------------
// Cell provenance and time travel
// ---------------------------------------------------------------------------

export interface SqliteCellRunHistoryItem {
  actionId: string;
  artifactSha256: string | null;
  attempt: number;
  connectorId: string;
  connectorVersion: string;
  createdAt: string;
  errorCode: string | null;
  errorMessage: string | null;
  finishedAt: string | null;
  id: string;
  latencyMs: number | null;
  output: unknown;
  providerUnits: unknown;
  startedAt: string | null;
  status: string;
}

export interface SqliteCellHistory {
  cell: { status: string; value: CellValue; version: number } | null;
  column: { id: string; kind: string; name: string; valueType: string };
  runs: SqliteCellRunHistoryItem[];
}

export async function getSqliteCellHistory(
  db: SqliteDatabase,
  scope: CellScope
): Promise<SqliteCellHistory> {
  await requireRole(db, scope, 'data.read');
  const [column] = await db
    .select({
      id: columns.id,
      kind: columns.kind,
      name: columns.name,
      valueType: columns.valueType,
    })
    .from(columns)
    .where(
      and(
        eq(columns.id, scope.columnId),
        eq(columns.tableId, scope.tableId),
        eq(columns.workspaceId, scope.workspaceId)
      )
    )
    .limit(1);
  if (!column) throw new SqliteGridAccessError('The column is not accessible.');
  const [cell] = await db
    .select()
    .from(cells)
    .where(
      and(
        eq(cells.rowId, scope.rowId),
        eq(cells.columnId, scope.columnId),
        eq(cells.tableId, scope.tableId),
        eq(cells.workspaceId, scope.workspaceId)
      )
    )
    .limit(1);
  if (!cell) return { cell: null, column, runs: [] };
  const runs = await db
    .select({ run: cellRuns, usage: usageLedger.providerUnits })
    .from(cellRuns)
    .leftJoin(
      usageLedger,
      and(
        eq(usageLedger.runId, cellRuns.id),
        eq(usageLedger.workspaceId, cellRuns.workspaceId)
      )
    )
    .where(
      and(
        eq(cellRuns.cellId, cell.id),
        eq(cellRuns.workspaceId, scope.workspaceId)
      )
    )
    .orderBy(desc(cellRuns.createdAt))
    .limit(50);
  return {
    cell: {
      status: cell.status,
      value: deserializeSqliteCellValue(cell),
      version: cell.version,
    },
    column,
    runs: runs.map(({ run, usage }) => ({
      actionId: run.actionId,
      artifactSha256: run.artifactSha256,
      attempt: run.attempt,
      connectorId: run.connectorId,
      connectorVersion: run.connectorVersion,
      createdAt: run.createdAt.toISOString(),
      errorCode: run.errorCode,
      errorMessage: run.errorMessage,
      finishedAt: run.finishedAt?.toISOString() ?? null,
      id: run.id,
      latencyMs:
        run.startedAt && run.finishedAt
          ? run.finishedAt.getTime() - run.startedAt.getTime()
          : null,
      output: run.output,
      providerUnits: usage ? safeJson(usage) : null,
      startedAt: run.startedAt?.toISOString() ?? null,
      status: run.status,
    })),
  };
}

/**
 * Puts the value of an earlier successful run back into the cell. The caller
 * derives `value` from the run output with the connector's own cell mapping,
 * so a revert gives exactly the value that the run wrote.
 */
export async function restoreSqliteCellFromRun(
  db: SqliteDatabase,
  scope: CellScope & {
    expectedVersion: number;
    runId: string;
    value: CellValue;
  }
): Promise<{ version: number }> {
  const value = editableCellValueSchema.parse(scope.value);
  await requireRole(db, scope, 'data.write');
  return withSqliteWriteTransaction(db, async (tx) => {
    const [target] = await tx
      .select({ cellId: cells.id, kind: columns.kind, version: cells.version })
      .from(cells)
      .innerJoin(
        columns,
        and(
          eq(columns.id, cells.columnId),
          eq(columns.workspaceId, cells.workspaceId),
          isNull(columns.archivedAt)
        )
      )
      .innerJoin(
        cellRuns,
        and(
          eq(cellRuns.cellId, cells.id),
          eq(cellRuns.workspaceId, cells.workspaceId),
          eq(cellRuns.id, scope.runId)
        )
      )
      .where(
        and(
          eq(cells.rowId, scope.rowId),
          eq(cells.columnId, scope.columnId),
          eq(cells.tableId, scope.tableId),
          eq(cells.workspaceId, scope.workspaceId),
          eq(cellRuns.status, 'succeeded')
        )
      )
      .limit(1);
    if (!target) {
      throw new SqliteGridValidationError(
        'Only a successful run of this cell can be restored.'
      );
    }
    if (target.kind !== 'connector') {
      throw new SqliteGridValidationError(
        'Only enrichment cells can be restored from a run.'
      );
    }
    const [updated] = await tx
      .update(cells)
      .set({
        ...serializeSqliteCellValue(value),
        status: 'succeeded',
        updatedAt: new Date(),
        version: sql`${cells.version} + 1`,
      })
      .where(
        and(
          eq(cells.id, target.cellId),
          eq(cells.version, scope.expectedVersion)
        )
      )
      .returning({ version: cells.version });
    if (!updated) {
      throw new SqliteGridConflictError(
        'The cell changed after you opened its history. Refresh and try again.'
      );
    }
    const changedFormulaIds = await recomputeDependentSqliteFormulasForRow(tx, {
      changedColumnIds: [scope.columnId],
      rowId: scope.rowId,
      tableId: scope.tableId,
      workspaceId: scope.workspaceId,
    });
    await recordSqliteRowMutationAndMaybeQueueSettlement(tx, {
      changedColumnIds: [scope.columnId, ...changedFormulaIds],
      rowId: scope.rowId,
      tableId: scope.tableId,
      workspaceId: scope.workspaceId,
    });
    return updated;
  });
}

// ---------------------------------------------------------------------------
// Adaptive waterfalls
// ---------------------------------------------------------------------------

export interface SqliteWaterfallInsights {
  currentOrder: string[];
  providers: WaterfallProviderStats[];
  suggestedOrder: string[];
}

export async function getSqliteWaterfallInsights(
  db: SqliteDatabase,
  scope: TableScope & { columnId: string }
): Promise<SqliteWaterfallInsights> {
  await requireRole(db, scope, 'data.read');
  const configuration = await readWaterfallConfiguration(db, scope);
  const outputs = await db
    .select({ output: cellRuns.output })
    .from(cellRuns)
    .innerJoin(
      cells,
      and(
        eq(cells.id, cellRuns.cellId),
        eq(cells.workspaceId, cellRuns.workspaceId)
      )
    )
    .where(
      and(
        eq(cells.columnId, scope.columnId),
        eq(cells.tableId, scope.tableId),
        eq(cellRuns.workspaceId, scope.workspaceId),
        eq(cellRuns.connectorId, 'http_waterfall')
      )
    )
    .orderBy(desc(cellRuns.createdAt))
    // ponytail: last 5k runs are enough signal; aggregate in SQL if tables grow past that.
    .limit(5_000);
  const stats = new Map<string, WaterfallProviderStats>(
    configuration.providers.map((provider) => [
      provider.id,
      {
        attempts: 0,
        errors: 0,
        matches: 0,
        name: provider.name,
        noMatches: 0,
        providerId: provider.id,
      },
    ])
  );
  for (const { output } of outputs) {
    const attempts = (output as { attempts?: unknown } | null)?.attempts;
    if (!Array.isArray(attempts)) continue;
    for (const attempt of attempts as Array<{
      outcome?: string;
      providerId?: string;
    }>) {
      const entry = attempt.providerId
        ? stats.get(attempt.providerId)
        : undefined;
      if (!entry) continue;
      entry.attempts += 1;
      if (attempt.outcome === 'match') entry.matches += 1;
      else if (attempt.outcome === 'no_match') entry.noMatches += 1;
      else entry.errors += 1;
    }
  }
  const providers = [...stats.values()];
  return {
    currentOrder: configuration.providers.map((provider) => provider.id),
    providers,
    suggestedOrder: rankWaterfallProviders(providers),
  };
}

/** Reorders the providers of a waterfall column. Future runs use the new order. */
export async function reorderSqliteWaterfallProviders(
  db: SqliteDatabase,
  scope: TableScope & { columnId: string; providerIds: string[] }
): Promise<{ order: string[] }> {
  await requireRole(db, scope, 'schema.manage');
  return withSqliteWriteTransaction(db, async (tx) => {
    const configuration = await readWaterfallConfiguration(tx, scope);
    const byId = new Map(configuration.providers.map((p) => [p.id, p]));
    if (
      scope.providerIds.length !== byId.size ||
      new Set(scope.providerIds).size !== byId.size ||
      scope.providerIds.some((id) => !byId.has(id))
    ) {
      throw new SqliteGridValidationError(
        'The new order must list each provider of the column exactly once.'
      );
    }
    const next = httpWaterfallColumnConfigurationSchema.parse({
      ...configuration,
      providers: scope.providerIds.map((id) => byId.get(id)),
    });
    await tx
      .update(columns)
      .set({ configuration: next, updatedAt: new Date() })
      .where(
        and(
          eq(columns.id, scope.columnId),
          eq(columns.workspaceId, scope.workspaceId)
        )
      );
    return { order: scope.providerIds };
  });
}

// ---------------------------------------------------------------------------
// Column settings: rename, run condition, and prompt/model (literal inputs)
// ---------------------------------------------------------------------------

export interface SqliteColumnSettingsChange {
  /** Replaces the value of existing literal inputs only, such as a prompt or a model. */
  literalInputs?: Record<string, unknown> | undefined;
  name?: string | undefined;
  /** null removes the condition. Connector-action columns only. */
  runCondition?: RunCondition | null | undefined;
}

export async function getSqliteColumnSettings(
  db: SqliteDatabase,
  scope: TableScope & { columnId: string }
): Promise<{
  editable: boolean;
  literalInputs: Record<string, unknown>;
  name: string;
  runCondition: RunCondition | null;
}> {
  await requireRole(db, scope, 'data.read');
  const [column] = await db
    .select({ configuration: columns.configuration, name: columns.name })
    .from(columns)
    .where(
      and(
        eq(columns.id, scope.columnId),
        eq(columns.tableId, scope.tableId),
        eq(columns.workspaceId, scope.workspaceId),
        isNull(columns.archivedAt)
      )
    )
    .limit(1);
  if (!column) throw new SqliteGridAccessError('The column is unavailable.');
  const parsed = connectorActionColumnConfigurationSchema.safeParse(
    column.configuration
  );
  if (!parsed.success) {
    const other = parseConditionalConfiguration(column.configuration);
    return {
      editable: other !== null,
      literalInputs: {},
      name: column.name,
      runCondition: other?.data.runCondition ?? null,
    };
  }
  return {
    editable: true,
    literalInputs: Object.fromEntries(
      Object.entries(parsed.data.inputBindings).flatMap(([key, binding]) =>
        binding.kind === 'literal' ? [[key, binding.value]] : []
      )
    ),
    name: column.name,
    runCondition: parsed.data.runCondition,
  };
}

export async function updateSqliteColumnSettings(
  db: SqliteDatabase,
  scope: TableScope & { columnId: string } & SqliteColumnSettingsChange
): Promise<{ id: string; name: string }> {
  await requireRole(db, scope, 'schema.manage');
  return withSqliteWriteTransaction(db, async (tx) => {
    const tableColumns = await tx
      .select({
        archivedAt: columns.archivedAt,
        configuration: columns.configuration,
        id: columns.id,
        name: columns.name,
      })
      .from(columns)
      .where(
        and(
          eq(columns.tableId, scope.tableId),
          eq(columns.workspaceId, scope.workspaceId)
        )
      );
    const column = tableColumns.find(
      (candidate) => candidate.id === scope.columnId && !candidate.archivedAt
    );
    if (!column) throw new SqliteGridAccessError('The column is unavailable.');

    const name = scope.name?.trim() ?? column.name;
    if (name.length === 0 || name.length > 120) {
      throw new SqliteGridValidationError(
        'A column name needs 1 to 120 characters.'
      );
    }
    if (
      tableColumns.some(
        (candidate) => candidate.id !== column.id && candidate.name === name
      )
    ) {
      throw new SqliteGridConflictError(
        'Another column already uses this name.'
      );
    }

    let configuration = column.configuration;
    if (scope.runCondition !== undefined || scope.literalInputs !== undefined) {
      const condition = scope.runCondition;
      if (
        condition &&
        (condition.columnId === column.id ||
          !tableColumns.some(
            (candidate) =>
              candidate.id === condition.columnId && !candidate.archivedAt
          ))
      ) {
        throw new SqliteGridValidationError(
          'The run condition must use another active column of this table.'
        );
      }
      const conditionPatch =
        condition !== undefined ? { runCondition: condition } : {};
      const parsed = connectorActionColumnConfigurationSchema.safeParse(
        column.configuration
      );
      if (!parsed.success) {
        const other = parseConditionalConfiguration(column.configuration);
        if (!other || Object.keys(scope.literalInputs ?? {}).length > 0) {
          throw new SqliteGridValidationError(
            other
              ? 'Only provider-action columns have literal inputs.'
              : 'Run conditions apply only to enrichment columns.'
          );
        }
        const next = other.schema.safeParse({
          ...other.data,
          ...conditionPatch,
        });
        if (!next.success) {
          throw new SqliteGridValidationError(
            'The new column settings are invalid.'
          );
        }
        configuration = next.data;
      } else {
        const inputBindings = { ...parsed.data.inputBindings };
        for (const [key, value] of Object.entries(scope.literalInputs ?? {})) {
          if (inputBindings[key]?.kind !== 'literal') {
            throw new SqliteGridValidationError(
              `The input ${key} is not an editable literal input.`
            );
          }
          inputBindings[key] = { kind: 'literal', value: value as never };
        }
        const next = connectorActionColumnConfigurationSchema.safeParse({
          ...parsed.data,
          inputBindings,
          ...conditionPatch,
        });
        if (!next.success) {
          throw new SqliteGridValidationError(
            'The new column settings are invalid.'
          );
        }
        configuration = next.data;
      }
    }

    await tx
      .update(columns)
      .set({ configuration, name, updatedAt: new Date() })
      .where(
        and(
          eq(columns.id, column.id),
          eq(columns.workspaceId, scope.workspaceId)
        )
      );
    return { id: column.id, name };
  });
}

/** HTTP lookup and waterfall columns: run condition only, no literal inputs. */
function parseConditionalConfiguration(configuration: unknown) {
  const waterfall =
    httpWaterfallColumnConfigurationSchema.safeParse(configuration);
  if (waterfall.success) {
    return {
      data: waterfall.data,
      schema: httpWaterfallColumnConfigurationSchema,
    };
  }
  const http = httpEnrichmentColumnConfigurationSchema.safeParse(configuration);
  if (http.success)
    return { data: http.data, schema: httpEnrichmentColumnConfigurationSchema };
  return null;
}

async function readWaterfallConfiguration(
  db: Pick<SqliteDatabase, 'select'>,
  scope: TableScope & { columnId: string }
) {
  const [column] = await db
    .select({ configuration: columns.configuration })
    .from(columns)
    .where(
      and(
        eq(columns.id, scope.columnId),
        eq(columns.tableId, scope.tableId),
        eq(columns.workspaceId, scope.workspaceId),
        isNull(columns.archivedAt)
      )
    )
    .limit(1);
  const parsed = httpWaterfallColumnConfigurationSchema.safeParse(
    column?.configuration
  );
  if (!parsed.success) {
    throw new SqliteGridValidationError(
      'The column is not a waterfall column.'
    );
  }
  return parsed.data;
}

// ---------------------------------------------------------------------------
// Known-good-row evaluations
// ---------------------------------------------------------------------------

export interface SqliteColumnEvaluation {
  candidates: Array<{
    accuracy: number | null;
    averageLatencyMs: number | null;
    columnId: string;
    compared: number;
    correct: number;
    missing: number;
    mismatches: Array<{ actual: string; expected: string; rowId: string }>;
    name: string;
    totalTokens: number;
  }>;
  expectedColumnId: string;
  labeledRows: number;
}

/**
 * Scores candidate columns against an "expected" input column. A row with a
 * non-empty expected cell counts as a labeled row. The run path is the normal
 * one: the user runs each candidate on the labeled rows first (for example
 * through a saved view), so ceilings, previews, and budgets still apply.
 */
export async function evaluateSqliteColumns(
  db: SqliteDatabase,
  scope: TableScope & { candidateColumnIds: string[]; expectedColumnId: string }
): Promise<SqliteColumnEvaluation> {
  await requireRole(db, scope, 'data.read');
  const ids = [scope.expectedColumnId, ...scope.candidateColumnIds];
  const columnRows = await db
    .select({ id: columns.id, name: columns.name })
    .from(columns)
    .where(
      and(
        inArray(columns.id, ids),
        eq(columns.tableId, scope.tableId),
        eq(columns.workspaceId, scope.workspaceId)
      )
    );
  if (columnRows.length !== new Set(ids).size) {
    throw new SqliteGridAccessError('A column is not accessible.');
  }
  const cellRows = await db
    .select()
    .from(cells)
    .where(
      and(
        inArray(cells.columnId, ids),
        eq(cells.tableId, scope.tableId),
        eq(cells.workspaceId, scope.workspaceId)
      )
    );
  const byColumn = new Map<string, Map<string, typeof cells.$inferSelect>>();
  for (const cell of cellRows) {
    const map = byColumn.get(cell.columnId) ?? new Map();
    map.set(cell.rowId, cell);
    byColumn.set(cell.columnId, map);
  }
  const expected = [...(byColumn.get(scope.expectedColumnId)?.values() ?? [])]
    .map((cell) => ({
      rowId: cell.rowId,
      text: comparableText(deserializeSqliteCellValue(cell)),
    }))
    .filter((item) => item.text !== '');

  const candidates = [];
  for (const columnId of scope.candidateColumnIds) {
    const candidateCells = byColumn.get(columnId) ?? new Map();
    let correct = 0;
    let missing = 0;
    const mismatches: SqliteColumnEvaluation['candidates'][number]['mismatches'] =
      [];
    const labeledCellIds: string[] = [];
    for (const item of expected) {
      const cell = candidateCells.get(item.rowId);
      const actual = cell
        ? comparableText(deserializeSqliteCellValue(cell))
        : '';
      if (cell) labeledCellIds.push(cell.id);
      if (!actual) missing += 1;
      else if (actual === item.text) correct += 1;
      else if (mismatches.length < 20)
        mismatches.push({ actual, expected: item.text, rowId: item.rowId });
    }
    const compared = expected.length - missing;
    const runStats = labeledCellIds.length
      ? await latestRunStats(db, scope.workspaceId, labeledCellIds)
      : { averageLatencyMs: null, totalTokens: 0 };
    candidates.push({
      accuracy: compared > 0 ? correct / compared : null,
      columnId,
      compared,
      correct,
      missing,
      mismatches,
      name:
        columnRows.find((column) => column.id === columnId)?.name ?? columnId,
      ...runStats,
    });
  }
  return {
    candidates,
    expectedColumnId: scope.expectedColumnId,
    labeledRows: expected.length,
  };
}

async function latestRunStats(
  db: SqliteDatabase,
  workspaceId: string,
  cellIds: string[]
): Promise<{ averageLatencyMs: number | null; totalTokens: number }> {
  const runs = await db
    .select({
      cellId: cellRuns.cellId,
      finishedAt: cellRuns.finishedAt,
      startedAt: cellRuns.startedAt,
      units: usageLedger.providerUnits,
    })
    .from(cellRuns)
    .leftJoin(usageLedger, eq(usageLedger.runId, cellRuns.id))
    .where(
      and(
        inArray(cellRuns.cellId, cellIds),
        eq(cellRuns.workspaceId, workspaceId),
        eq(cellRuns.status, 'succeeded')
      )
    )
    .orderBy(desc(cellRuns.createdAt));
  const seen = new Set<string>();
  let tokens = 0;
  let latencyTotal = 0;
  let latencyCount = 0;
  for (const run of runs) {
    if (seen.has(run.cellId)) continue; // latest successful run per cell only
    seen.add(run.cellId);
    tokens += readTotalTokens(run.units);
    if (run.startedAt && run.finishedAt) {
      latencyTotal += run.finishedAt.getTime() - run.startedAt.getTime();
      latencyCount += 1;
    }
  }
  return {
    averageLatencyMs: latencyCount
      ? Math.round(latencyTotal / latencyCount)
      : null,
    totalTokens: tokens,
  };
}

/** Case- and whitespace-insensitive text used to compare an answer to its label. */
export function comparableText(value: CellValue): string {
  if (value.type === 'empty') return '';
  const text =
    typeof value.value === 'string' ? value.value : JSON.stringify(value.value);
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

// ---------------------------------------------------------------------------
// Spend budgets on the user's own keys
// ---------------------------------------------------------------------------

export type BudgetPeriod = 'day' | 'month';

export interface SqliteProviderSpend {
  budget: { maxRequests: number | null; maxTokens: number | null } | null;
  connectorId: string;
  period: BudgetPeriod;
  requests: number;
  tokens: number;
}

export function budgetPeriodStart(
  period: BudgetPeriod,
  now = new Date()
): Date {
  return period === 'day'
    ? new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
      )
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

async function measureSpend(
  db: Pick<SqliteDatabase, 'select'>,
  input: { connectorId: string; period: BudgetPeriod; workspaceId: string },
  now = new Date()
): Promise<{ requests: number; tokens: number }> {
  const since = budgetPeriodStart(input.period, now);
  const runs = await db
    .select({ attempt: cellRuns.attempt, units: usageLedger.providerUnits })
    .from(cellRuns)
    .leftJoin(usageLedger, eq(usageLedger.runId, cellRuns.id))
    .where(
      and(
        eq(cellRuns.workspaceId, input.workspaceId),
        eq(cellRuns.connectorId, input.connectorId),
        gte(cellRuns.startedAt, since)
      )
    );
  // Waterfall provider calls are HTTP requests: count each recorded attempt
  // against `http`, and at least one for a run that is still running.
  let waterfallHttpRequests = 0;
  if (input.connectorId === 'http') {
    const waterfallRuns = await db
      .select({ output: cellRuns.output })
      .from(cellRuns)
      .where(
        and(
          eq(cellRuns.workspaceId, input.workspaceId),
          eq(cellRuns.connectorId, 'http_waterfall'),
          gte(cellRuns.startedAt, since)
        )
      );
    for (const run of waterfallRuns) {
      const attempts = (run.output as { attempts?: unknown } | null)?.attempts;
      waterfallHttpRequests += Array.isArray(attempts)
        ? Math.max(1, attempts.length)
        : 1;
    }
  }
  // "Ask this table" questions spend on the same provider budget.
  const questions = await db
    .select({ tokens: assistantQuestions.totalTokens })
    .from(assistantQuestions)
    .where(
      and(
        eq(assistantQuestions.workspaceId, input.workspaceId),
        eq(assistantQuestions.connectorId, input.connectorId),
        gte(assistantQuestions.startedAt, since)
      )
    );
  return {
    // Each retry is a separate provider request.
    requests:
      runs.reduce((sum, run) => sum + Math.max(1, run.attempt), 0) +
      questions.length +
      waterfallHttpRequests,
    tokens:
      runs.reduce((sum, run) => sum + readTotalTokens(run.units), 0) +
      questions.reduce((sum, question) => sum + (question.tokens ?? 0), 0),
  };
}

export async function listSqliteProviderSpend(
  db: SqliteDatabase,
  scope: { userId: string; workspaceId: string }
): Promise<SqliteProviderSpend[]> {
  await requireWorkspaceMember(db, scope);
  const budgets = await db
    .select()
    .from(providerBudgets)
    .where(eq(providerBudgets.workspaceId, scope.workspaceId));
  const used = await db
    .selectDistinct({ connectorId: cellRuns.connectorId })
    .from(cellRuns)
    .where(eq(cellRuns.workspaceId, scope.workspaceId));
  const keys = new Map<string, { connectorId: string; period: BudgetPeriod }>();
  for (const { connectorId } of used) {
    keys.set(`${connectorId}:month`, { connectorId, period: 'month' });
  }
  for (const { connectorId, period } of budgets) {
    keys.set(`${connectorId}:${period}`, { connectorId, period });
  }
  const result: SqliteProviderSpend[] = [];
  for (const key of [...keys.values()].sort((a, b) =>
    `${a.connectorId}${a.period}`.localeCompare(`${b.connectorId}${b.period}`)
  )) {
    const budget = budgets.find(
      (item) =>
        item.connectorId === key.connectorId && item.period === key.period
    );
    result.push({
      budget: budget
        ? { maxRequests: budget.maxRequests, maxTokens: budget.maxTokens }
        : null,
      ...key,
      ...(await measureSpend(db, { ...key, workspaceId: scope.workspaceId })),
    });
  }
  return result;
}

export async function setSqliteProviderBudget(
  db: SqliteDatabase,
  scope: {
    connectorId: string;
    maxRequests: number | null;
    maxTokens: number | null;
    period: BudgetPeriod;
    userId: string;
    workspaceId: string;
  }
): Promise<void> {
  const role = await requireWorkspaceMember(db, scope);
  if (!hasWorkspacePermission(role, 'schema.manage')) {
    throw new SqliteGridAccessError('Only a workspace admin can set budgets.');
  }
  if (scope.maxRequests === null && scope.maxTokens === null) {
    await db
      .delete(providerBudgets)
      .where(
        and(
          eq(providerBudgets.workspaceId, scope.workspaceId),
          eq(providerBudgets.connectorId, scope.connectorId),
          eq(providerBudgets.period, scope.period)
        )
      );
    return;
  }
  await db
    .insert(providerBudgets)
    .values({
      connectorId: scope.connectorId,
      maxRequests: scope.maxRequests,
      maxTokens: scope.maxTokens,
      period: scope.period,
      workspaceId: scope.workspaceId,
    })
    .onConflictDoUpdate({
      set: {
        maxRequests: scope.maxRequests,
        maxTokens: scope.maxTokens,
        updatedAt: new Date(),
      },
      target: [
        providerBudgets.workspaceId,
        providerBudgets.connectorId,
        providerBudgets.period,
      ],
    });
}

/**
 * Worker-side guard. Returns a reason when a budget for this connector is
 * already used up. The current run is already marked running, so it is
 * counted: a limit of N allows N runs in the period.
 */
export async function checkSqliteProviderBudget(
  db: Pick<SqliteDatabase, 'select'>,
  input: { connectorId: string; workspaceId: string },
  now = new Date()
): Promise<string | null> {
  const budgets = await db
    .select()
    .from(providerBudgets)
    .where(
      and(
        eq(providerBudgets.workspaceId, input.workspaceId),
        eq(providerBudgets.connectorId, input.connectorId)
      )
    );
  for (const budget of budgets) {
    const spend = await measureSpend(
      db,
      { ...input, period: budget.period },
      now
    );
    if (budget.maxRequests !== null && spend.requests > budget.maxRequests) {
      return `The ${budget.period}ly request budget for ${input.connectorId} (${budget.maxRequests}) is used up.`;
    }
    if (budget.maxTokens !== null && spend.tokens >= budget.maxTokens) {
      return `The ${budget.period}ly token budget for ${input.connectorId} (${budget.maxTokens}) is used up.`;
    }
  }
  return null;
}

async function requireWorkspaceMember(
  db: Pick<SqliteDatabase, 'select'>,
  scope: { userId: string; workspaceId: string }
) {
  const [member] = await db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, scope.workspaceId),
        eq(workspaceMembers.userId, scope.userId)
      )
    )
    .limit(1);
  if (!member)
    throw new SqliteGridAccessError('The workspace is not accessible.');
  return member.role;
}

function readTotalTokens(units: unknown): number {
  const parsed = typeof units === 'string' ? safeJson(units) : units;
  const total = (parsed as { totalTokens?: unknown } | null)?.totalTokens;
  return typeof total === 'number' && Number.isFinite(total) ? total : 0;
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}
