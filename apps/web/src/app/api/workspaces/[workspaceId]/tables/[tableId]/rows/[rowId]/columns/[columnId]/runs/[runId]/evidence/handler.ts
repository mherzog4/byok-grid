import {
  getSqliteCellRunEvidence,
  type SqliteDatabase,
  SqliteRunEvidenceAccessError,
} from '@byok-table/db';
import { entityIdSchema } from '@byok-table/domain';

interface RouteContext {
  params: Promise<{
    columnId: string;
    rowId: string;
    runId: string;
    tableId: string;
    workspaceId: string;
  }>;
}

export function createRunEvidenceHandler(dependencies: {
  db: SqliteDatabase;
  getUser: (request: Request) => Promise<{ id: string } | null>;
  unexpectedError: (error: unknown, request: Request) => Response;
}) {
  return async function GET(request: Request, context: RouteContext) {
    const user = await dependencies.getUser(request);
    if (!user)
      return Response.json({ error: 'Unauthorized.' }, { status: 401 });
    try {
      const { runId: rawRunId, ...scope } = await context.params;
      const runId = entityIdSchema.parse(rawRunId);
      const evidence = await getSqliteCellRunEvidence(dependencies.db, {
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
      return dependencies.unexpectedError(error, request);
    }
  };
}
