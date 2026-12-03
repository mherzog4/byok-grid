import {
  getSqliteCellRunEvidence,
  SqliteRunEvidenceAccessError,
} from '@byok-grid/db';
import { entityIdSchema } from '@byok-grid/domain';
import { getApiUser } from '@/lib/grid-api';
import { unexpectedApiErrorResponse } from '@/lib/request-correlation';
import { sqliteDb } from '@/lib/sqlite-database';

interface RouteContext {
  params: Promise<{
    columnId: string;
    rowId: string;
    runId: string;
    tableId: string;
    workspaceId: string;
  }>;
}

export async function GET(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    const { runId: rawRunId, ...scope } = await context.params;
    const runId = entityIdSchema.parse(rawRunId);
    const evidence = await getSqliteCellRunEvidence(sqliteDb, {
      ...scope,
      runId,
      userId: user.id,
    });
    return new Response(`${JSON.stringify(evidence, null, 2)}\n`, {
      headers: {
        'cache-control': 'private, no-store',
        'content-disposition': `attachment; filename="connector-run-${runId}.json"`,
        'content-type': 'application/json; charset=utf-8',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    if (error instanceof SqliteRunEvidenceAccessError) {
      return Response.json({ error: 'Not found.' }, { status: 404 });
    }
    return unexpectedApiErrorResponse('grid', error, request);
  }
}
