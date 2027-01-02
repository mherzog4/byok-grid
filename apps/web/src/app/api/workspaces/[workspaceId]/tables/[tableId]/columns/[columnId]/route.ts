import { readApiJsonBody } from '@/lib/request-body';
import {
  getSqliteColumnSettings,
  updateSqliteColumnSettings,
} from '@byok-table/db';
import { runConditionSchema } from '@byok-table/domain';
import { getApiUser, gridErrorResponse } from '@/lib/grid-api';
import { sqliteDb } from '@/lib/sqlite-database';
import { z } from 'zod';

interface RouteContext {
  params: Promise<{ columnId: string; tableId: string; workspaceId: string }>;
}

const settingsSchema = z.strictObject({
  literalInputs: z.record(z.string().max(64), z.json()).optional(),
  name: z.string().max(120).optional(),
  runCondition: runConditionSchema.nullable().optional(),
});

export async function GET(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    return Response.json(
      await getSqliteColumnSettings(sqliteDb, {
        ...(await context.params),
        userId: user.id,
      })
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}

/** Edit a column in place: name, "only run if" condition, and prompt/model inputs. */
export async function PATCH(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  const body = await readApiJsonBody(request);
  if (body instanceof Response) return body;
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'The column settings are invalid.' },
      { status: 400 }
    );
  }
  try {
    return Response.json(
      await updateSqliteColumnSettings(sqliteDb, {
        ...(await context.params),
        ...parsed.data,
        userId: user.id,
      })
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}
