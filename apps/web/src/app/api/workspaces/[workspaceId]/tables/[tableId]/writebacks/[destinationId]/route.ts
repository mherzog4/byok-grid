import { readApiJsonBody } from '@/lib/request-body';
import { updateSqliteWritebackDestination } from '@byok-table/db';
import { writebackDestinationUpdateSchema } from '@byok-table/domain';
import { getApiUser } from '@/lib/grid-api';
import { writebackErrorResponse } from '@/lib/writeback-api';
import { sqliteDb } from '@/lib/sqlite-database';

interface RouteContext {
  params: Promise<{
    destinationId: string;
    tableId: string;
    workspaceId: string;
  }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  const body = await readApiJsonBody(request);
  if (body instanceof Response) return body;
  const parsed = writebackDestinationUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'The writeback destination update is invalid.' },
      { status: 422 }
    );
  }
  try {
    const { destinationId, tableId, workspaceId } = await context.params;
    return Response.json(
      await updateSqliteWritebackDestination(sqliteDb, {
        destinationId,
        ...parsed.data,
        tableId,
        userId: user.id,
        workspaceId,
      })
    );
  } catch (error) {
    return writebackErrorResponse(error, request);
  }
}
