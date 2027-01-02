import { previewSqliteWritebackDelivery } from '@byok-table/db';
import { getApiUser } from '@/lib/grid-api';
import { writebackErrorResponse } from '@/lib/writeback-api';
import { sqliteDb } from '@/lib/sqlite-database';
import { z } from 'zod';

interface RouteContext {
  params: Promise<{
    destinationId: string;
    tableId: string;
    workspaceId: string;
  }>;
}

/** Dry run: GET ?rowId= returns the payload and its diff. Nothing is sent. */
export async function GET(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  const rowId = z
    .uuid()
    .safeParse(new URL(request.url).searchParams.get('rowId'));
  if (!rowId.success) {
    return Response.json({ error: 'A rowId is required.' }, { status: 422 });
  }
  try {
    return Response.json(
      await previewSqliteWritebackDelivery(sqliteDb, {
        ...(await context.params),
        rowId: rowId.data,
        userId: user.id,
      })
    );
  } catch (error) {
    return writebackErrorResponse(error, request);
  }
}
