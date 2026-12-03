import {
  projectRedactedRunEvidence,
  type RedactedRunEvidence,
} from '@byok-grid/security';
import { and, desc, eq } from 'drizzle-orm';
import type { SqliteDatabase } from './client';
import { cellRuns, cells, workspaceMembers } from './schema';

export class SqliteRunEvidenceAccessError extends Error {}

interface RunScope {
  columnId: string;
  rowId: string;
  tableId: string;
  userId: string;
  workspaceId: string;
}

const safeRunSelection = {
  actionId: cellRuns.actionId,
  artifactSha256: cellRuns.artifactSha256,
  attempt: cellRuns.attempt,
  connectorId: cellRuns.connectorId,
  connectorVersion: cellRuns.connectorVersion,
  errorCode: cellRuns.errorCode,
  evidence: cellRuns.evidence,
  finishedAt: cellRuns.finishedAt,
  id: cellRuns.id,
  manifestSha256: cellRuns.manifestSha256,
  observedAt: cellRuns.observedAt,
  protocolVersion: cellRuns.protocolVersion,
  publisherKeyIds: cellRuns.publisherKeyIds,
  registrySha256: cellRuns.registrySha256,
  resultOutcome: cellRuns.resultOutcome,
  startedAt: cellRuns.startedAt,
  status: cellRuns.status,
};

export async function listSqliteCellRunHistory(
  db: SqliteDatabase,
  scope: RunScope,
  limit = 20
): Promise<RedactedRunEvidence[]> {
  const rows = await scopedRunQuery(db, scope, null)
    .orderBy(desc(cellRuns.createdAt), desc(cellRuns.id))
    .limit(Math.max(1, Math.min(limit, 50)));
  return rows.map(projectRedactedRunEvidence);
}

export async function getSqliteCellRunEvidence(
  db: SqliteDatabase,
  scope: RunScope & { runId: string }
): Promise<RedactedRunEvidence> {
  const [run] = await scopedRunQuery(db, scope, scope.runId).limit(1);
  if (!run) throw new SqliteRunEvidenceAccessError('Run not found.');
  return projectRedactedRunEvidence(run);
}

function scopedRunQuery(
  db: SqliteDatabase,
  scope: RunScope,
  runId: string | null
) {
  return db
    .select(safeRunSelection)
    .from(cellRuns)
    .innerJoin(
      cells,
      and(
        eq(cells.id, cellRuns.cellId),
        eq(cells.workspaceId, cellRuns.workspaceId)
      )
    )
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, cellRuns.workspaceId),
        eq(workspaceMembers.userId, scope.userId)
      )
    )
    .where(
      and(runScopePredicate(scope), runId ? eq(cellRuns.id, runId) : undefined)
    );
}

function runScopePredicate(scope: RunScope) {
  return and(
    eq(cellRuns.workspaceId, scope.workspaceId),
    eq(cells.tableId, scope.tableId),
    eq(cells.rowId, scope.rowId),
    eq(cells.columnId, scope.columnId)
  )!;
}
