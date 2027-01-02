import {
  projectRedactedRunEvidence,
  type RedactedRunEvidence,
} from '@byok-table/security';
import { and, desc, eq, lt, or, sql } from 'drizzle-orm';
import type { Database } from './client';
import { cellRuns, cells, workspaceMembers } from './schema';

export class RunEvidenceAccessError extends Error {}
export class RunEvidenceValidationError extends Error {}

interface RunScope {
  columnId: string;
  rowId: string;
  tableId: string;
  userId: string;
  workspaceId: string;
}

interface RunHistoryCursor {
  createdAtMicros: string;
  id: string;
}

const safeRunSelection = {
  actionId: cellRuns.actionId,
  artifactSha256: cellRuns.artifactSha256,
  attempt: cellRuns.attempt,
  connectorId: cellRuns.connectorId,
  connectorVersion: cellRuns.connectorVersion,
  createdAtMicros: sql<string>`floor(extract(epoch from ${cellRuns.createdAt}) * 1000000)::bigint::text`,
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

export async function listCellRunHistory(
  db: Database,
  scope: RunScope,
  options: { cursor?: string | null; limit?: number } = {}
): Promise<{ runs: RedactedRunEvidence[]; nextCursor: string | null }> {
  const limit = Math.max(1, Math.min(options.limit ?? 20, 50));
  const cursor = options.cursor ? decodeRunHistoryCursor(options.cursor) : null;
  const rows = await scopedRunQuery(db, scope, null, cursor)
    .orderBy(desc(cellRuns.createdAt), desc(cellRuns.id))
    .limit(limit + 1);
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    nextCursor: hasMore && last ? encodeRunHistoryCursor(last) : null,
    runs: page.map(projectRedactedRunEvidence),
  };
}

export async function getCellRunEvidence(
  db: Database,
  scope: RunScope & { runId: string }
): Promise<RedactedRunEvidence> {
  const [run] = await scopedRunQuery(db, scope, scope.runId, null).limit(1);
  if (!run) throw new RunEvidenceAccessError('Run not found.');
  return projectRedactedRunEvidence(run);
}

function scopedRunQuery(
  db: Database,
  scope: RunScope,
  runId: string | null,
  cursor: RunHistoryCursor | null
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
      and(
        eq(cellRuns.workspaceId, scope.workspaceId),
        eq(cells.tableId, scope.tableId),
        eq(cells.rowId, scope.rowId),
        eq(cells.columnId, scope.columnId),
        runId ? eq(cellRuns.id, runId) : undefined,
        cursor
          ? or(
              sql`${cellRuns.createdAt} < to_timestamp(${cursor.createdAtMicros}::numeric / 1000000)`,
              and(
                sql`${cellRuns.createdAt} = to_timestamp(${cursor.createdAtMicros}::numeric / 1000000)`,
                lt(cellRuns.id, cursor.id)
              )
            )
          : undefined
      )
    );
}

function encodeRunHistoryCursor(cursor: RunHistoryCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

function decodeRunHistoryCursor(cursor: string): RunHistoryCursor {
  if (cursor.length > 512) {
    throw new RunEvidenceValidationError('The run history cursor is invalid.');
  }
  try {
    const value = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8')
    ) as unknown;
    if (!value || typeof value !== 'object') throw new Error('Invalid cursor.');
    const candidate = value as Record<string, unknown>;
    if (
      typeof candidate.createdAtMicros !== 'string' ||
      !/^\d{1,20}$/.test(candidate.createdAtMicros) ||
      typeof candidate.id !== 'string' ||
      candidate.id.length === 0 ||
      candidate.id.length > 128
    ) {
      throw new Error('Invalid cursor shape.');
    }
    return {
      createdAtMicros: candidate.createdAtMicros,
      id: candidate.id,
    };
  } catch (cause) {
    throw new RunEvidenceValidationError('The run history cursor is invalid.', {
      cause,
    });
  }
}
