import { readApiJsonBody } from '@/lib/request-body';
import { getSqliteCellHistory, restoreSqliteCellFromRun } from '@byok-table/db';
import { getApiUser, gridErrorResponse } from '@/lib/grid-api';
import { deriveRunCellValue } from '@/lib/run-values';
import { sqliteDb } from '@/lib/sqlite-database';
import { z } from 'zod';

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
    const scope = { ...(await context.params), userId: user.id };
    const history = await getSqliteCellHistory(sqliteDb, scope);
    return Response.json({
      ...history,
      runs: history.runs.map((run) => ({
        ...run,
        value: deriveRunCellValue(run),
      })),
    });
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}

const restoreSchema = z.object({
  expectedVersion: z.number().int().positive(),
  runId: z.uuid(),
});

/** Restores the value of an earlier successful run. */
export async function POST(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  const body = await readApiJsonBody(request);
  if (body instanceof Response) return body;
  const parsed = restoreSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'The restore request is invalid.' },
      { status: 400 }
    );
  }
  try {
    const scope = { ...(await context.params), userId: user.id };
    const history = await getSqliteCellHistory(sqliteDb, scope);
    const run = history.runs.find((item) => item.id === parsed.data.runId);
    const value = run ? deriveRunCellValue(run) : null;
    if (!value) {
      return Response.json(
        { error: 'Only a successful run of this cell can be restored.' },
        { status: 422 }
      );
    }
    return Response.json(
      await restoreSqliteCellFromRun(sqliteDb, {
        ...scope,
        expectedVersion: parsed.data.expectedVersion,
        runId: parsed.data.runId,
        value,
      })
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}
