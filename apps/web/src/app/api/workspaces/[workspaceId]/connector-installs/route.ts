import { readApiJsonBody } from '@/lib/request-body';
import {
  listSqliteConnectorInstalls,
  setSqliteConnectorInstalled,
} from '@byok-table/db';
import { loadSandboxConnectorRegistry } from '@byok-table/connectors';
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
    return Response.json(
      await listSqliteConnectorInstalls(sqliteDb, {
        ...(await context.params),
        userId: user.id,
      })
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}

const installSchema = z.strictObject({
  connectorId: z.string().max(64),
  installed: z.boolean(),
});

/** Install or remove a community connector. Only signed registry entries qualify. */
export async function PUT(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  const body = await readApiJsonBody(request);
  if (body instanceof Response) return body;
  const parsed = installSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'The install request is invalid.' },
      { status: 400 }
    );
  }
  const available = loadSandboxConnectorRegistry().some(
    (connector) =>
      connector.catalog && connector.manifest.id === parsed.data.connectorId
  );
  if (parsed.data.installed && !available) {
    return Response.json(
      { error: 'The connector is not in the signed registry of this server.' },
      { status: 422 }
    );
  }
  try {
    await setSqliteConnectorInstalled(sqliteDb, {
      ...(await context.params),
      ...parsed.data,
      userId: user.id,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}
