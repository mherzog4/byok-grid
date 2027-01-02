import { readApiJsonBody } from '@/lib/request-body';
import {
  createSqliteWorkspaceTable,
  listSqliteWorkspaceTables,
} from '@byok-table/db';
import { createTableRequestSchema } from '@byok-table/domain';
import { getApiUser, gridErrorResponse } from '@/lib/grid-api';
import { sqliteDb } from '@/lib/sqlite-database';

interface RouteContext {
  params: Promise<{ workspaceId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    const { workspaceId } = await context.params;
    return Response.json(
      await listSqliteWorkspaceTables(sqliteDb, {
        userId: user.id,
        workspaceId,
      })
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}

export async function POST(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });

  try {
    const body = await readApiJsonBody(request);
    if (body instanceof Response) return body;
    const parsed = createTableRequestSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid table.' },
        { status: 400 }
      );
    }
    const { workspaceId } = await context.params;
    return Response.json(
      await createSqliteWorkspaceTable(sqliteDb, {
        ...parsed.data,
        userId: user.id,
        workspaceId,
      }),
      { status: 201 }
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}
