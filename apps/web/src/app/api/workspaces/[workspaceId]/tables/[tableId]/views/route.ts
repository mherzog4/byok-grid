import { readApiJsonBody } from '@/lib/request-body';
import {
  createSqliteSavedGridView,
  listSqliteSavedGridViews,
} from '@byok-table/db';
import { savedGridViewRequestSchema } from '@byok-table/domain';
import { getApiUser, gridErrorResponse } from '@/lib/grid-api';
import { sqliteDb } from '@/lib/sqlite-database';

interface RouteContext {
  params: Promise<{ tableId: string; workspaceId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    const { tableId, workspaceId } = await context.params;
    return Response.json(
      await listSqliteSavedGridViews(sqliteDb, {
        tableId,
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
    const parsed = savedGridViewRequestSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid saved view.' },
        { status: 400 }
      );
    }
    const { tableId, workspaceId } = await context.params;
    return Response.json(
      await createSqliteSavedGridView(sqliteDb, {
        ...parsed.data,
        tableId,
        userId: user.id,
        workspaceId,
      }),
      { status: 201 }
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}
