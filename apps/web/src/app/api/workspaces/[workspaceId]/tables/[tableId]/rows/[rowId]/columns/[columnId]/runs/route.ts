import {
  listSqliteCellRunHistory,
  SqliteRunEvidenceAccessError,
} from '@byok-grid/db';
import { getApiUser } from '@/lib/grid-api';
import { unexpectedApiErrorResponse } from '@/lib/request-correlation';
import { sqliteDb } from '@/lib/sqlite-database';

interface RouteContext {
  params: Promise<{
    columnId: string;
    rowId: string;
    tableId: string;
    workspaceId: string;
  }>;
}

export async function GET(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    const scope = await context.params;
    return Response.json(
      {
        runs: await listSqliteCellRunHistory(sqliteDb, {
          ...scope,
          userId: user.id,
        }),
      },
      { headers: { 'cache-control': 'private, no-store' } }
    );
  } catch (error) {
    if (error instanceof SqliteRunEvidenceAccessError) {
      return Response.json({ error: 'Not found.' }, { status: 404 });
    }
    return unexpectedApiErrorResponse('grid', error, request);
  }
}
