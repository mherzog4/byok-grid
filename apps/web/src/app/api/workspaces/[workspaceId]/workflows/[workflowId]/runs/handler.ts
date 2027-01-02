import { listSqliteWorkflowRuns, type SqliteDatabase } from '@byok-table/db';
import { z } from 'zod';

const runHistoryLimitSchema = z.coerce.number().int().min(1).max(100);

interface RouteContext {
  params: Promise<{ workflowId: string; workspaceId: string }>;
}

export function createWorkflowRunHistoryHandler(dependencies: {
  db: SqliteDatabase;
  errorResponse: (error: unknown, request: Request) => Response;
  getUser: (request: Request) => Promise<{ id: string } | null>;
}) {
  return async function GET(request: Request, context: RouteContext) {
    const user = await dependencies.getUser(request);
    if (!user)
      return Response.json({ error: 'Unauthorized.' }, { status: 401 });

    const searchParams = new URL(request.url).searchParams;
    const parsedLimit = runHistoryLimitSchema.safeParse(
      searchParams.get('limit') ?? 20
    );
    if (!parsedLimit.success) {
      return Response.json(
        { error: 'The run history limit must be between 1 and 100.' },
        { status: 400 }
      );
    }

    try {
      const { workflowId, workspaceId } = await context.params;
      return Response.json(
        await listSqliteWorkflowRuns(dependencies.db, {
          cursor: searchParams.get('cursor'),
          limit: parsedLimit.data,
          userId: user.id,
          workflowId,
          workspaceId,
        }),
        { headers: { 'cache-control': 'private, no-store' } }
      );
    } catch (error) {
      return dependencies.errorResponse(error, request);
    }
  };
}
