import { readApiJsonBody } from '@/lib/request-body';
import {
  getSqliteWaterfallInsights,
  reorderSqliteWaterfallProviders,
} from '@byok-table/db';
import { getApiUser, gridErrorResponse } from '@/lib/grid-api';
import { sqliteDb } from '@/lib/sqlite-database';
import { z } from 'zod';

interface RouteContext {
  params: Promise<{ columnId: string; tableId: string; workspaceId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    return Response.json(
      await getSqliteWaterfallInsights(sqliteDb, {
        ...(await context.params),
        userId: user.id,
      })
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}

const reorderSchema = z.object({
  providerIds: z.array(z.uuid()).min(2).max(10),
});

/** Applies a provider order, usually the suggested one from GET. */
export async function PUT(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  const body = await readApiJsonBody(request);
  if (body instanceof Response) return body;
  const parsed = reorderSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'The provider order is invalid.' },
      { status: 400 }
    );
  }
  try {
    return Response.json(
      await reorderSqliteWaterfallProviders(sqliteDb, {
        ...(await context.params),
        providerIds: parsed.data.providerIds,
        userId: user.id,
      })
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}
