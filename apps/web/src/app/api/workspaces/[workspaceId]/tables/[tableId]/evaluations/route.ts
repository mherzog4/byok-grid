import { readApiJsonBody } from '@/lib/request-body';
import { evaluateSqliteColumns } from '@byok-table/db';
import { getApiUser, gridErrorResponse } from '@/lib/grid-api';
import { sqliteDb } from '@/lib/sqlite-database';
import { z } from 'zod';

interface RouteContext {
  params: Promise<{ tableId: string; workspaceId: string }>;
}

const evaluationSchema = z.object({
  candidateColumnIds: z.array(z.uuid()).min(1).max(8),
  expectedColumnId: z.uuid(),
});

/** Read-only: scores candidate columns against an expected-value column. */
export async function POST(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  const body = await readApiJsonBody(request);
  if (body instanceof Response) return body;
  const parsed = evaluationSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'The evaluation request is invalid.' },
      { status: 400 }
    );
  }
  try {
    return Response.json(
      await evaluateSqliteColumns(sqliteDb, {
        ...(await context.params),
        ...parsed.data,
        userId: user.id,
      })
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}
