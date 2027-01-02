import {
  listSqliteCellRunHistory,
  type SqliteDatabase,
  SqliteRunEvidenceAccessError,
  SqliteRunEvidenceValidationError,
} from '@byok-table/db';

interface RouteContext {
  params: Promise<{
    columnId: string;
    rowId: string;
    tableId: string;
    workspaceId: string;
  }>;
}

export function createRunHistoryHandler(dependencies: {
  db: SqliteDatabase;
  getUser: (request: Request) => Promise<{ id: string } | null>;
  unexpectedError: (error: unknown, request: Request) => Response;
}) {
  return async function GET(request: Request, context: RouteContext) {
    const user = await dependencies.getUser(request);
    if (!user)
      return Response.json({ error: 'Unauthorized.' }, { status: 401 });
    try {
      const scope = await context.params;
      const cursor = new URL(request.url).searchParams.get('cursor');
      return Response.json(
        await listSqliteCellRunHistory(
          dependencies.db,
          { ...scope, userId: user.id },
          { cursor }
        ),
        { headers: { 'cache-control': 'private, no-store' } }
      );
    } catch (error) {
      if (error instanceof SqliteRunEvidenceValidationError) {
        return Response.json(
          { error: 'The cursor is invalid.' },
          { status: 400 }
        );
      }
      if (error instanceof SqliteRunEvidenceAccessError) {
        return Response.json({ error: 'Not found.' }, { status: 404 });
      }
      return dependencies.unexpectedError(error, request);
    }
  };
}
