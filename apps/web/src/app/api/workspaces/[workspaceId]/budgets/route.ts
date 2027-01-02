import { readApiJsonBody } from '@/lib/request-body';
import {
  listSqliteProviderSpend,
  setSqliteProviderBudget,
} from '@byok-table/db';
import { getApiUser, gridErrorResponse } from '@/lib/grid-api';
import { sqliteDb } from '@/lib/sqlite-database';
import { z } from 'zod';

interface RouteContext {
  params: Promise<{ workspaceId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    const { workspaceId } = await context.params;
    return Response.json(
      await listSqliteProviderSpend(sqliteDb, { userId: user.id, workspaceId })
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}

const limit = z.number().int().min(0).max(1_000_000_000).nullable();
const budgetSchema = z.object({
  connectorId: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
  maxRequests: limit,
  maxTokens: limit,
  period: z.enum(['day', 'month']),
});

/** Sets a budget. Both limits null removes it. */
export async function PUT(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  const body = await readApiJsonBody(request);
  if (body instanceof Response) return body;
  const parsed = budgetSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'The budget is invalid.' }, { status: 400 });
  }
  try {
    const { workspaceId } = await context.params;
    await setSqliteProviderBudget(sqliteDb, {
      ...parsed.data,
      userId: user.id,
      workspaceId,
    });
    return Response.json(
      await listSqliteProviderSpend(sqliteDb, { userId: user.id, workspaceId })
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}
