import { readApiJsonBody } from '@/lib/request-body';
import {
  askSqliteTable,
  listSqliteAssistantQuestions,
  SqliteConnectorRevokedError,
} from '@byok-table/db';
import { getBuiltInConnectorManifest } from '@byok-table/connectors';
import { getApiUser, gridErrorResponse } from '@/lib/grid-api';
import { sqliteDb } from '@/lib/sqlite-database';
import { z } from 'zod';

interface RouteContext {
  params: Promise<{ tableId: string; workspaceId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    return Response.json(
      await listSqliteAssistantQuestions(sqliteDb, {
        ...(await context.params),
        userId: user.id,
      })
    );
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}

const askSchema = z.strictObject({
  connectorId: z.string().max(64),
  credentialId: z.uuid().nullable(),
  question: z.string().max(2_000),
});

/** Queue a question. The worker answers it with the chosen AI credential. */
export async function POST(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  const body = await readApiJsonBody(request);
  if (body instanceof Response) return body;
  const parsed = askSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'The question is invalid.' },
      { status: 400 }
    );
  }
  const manifest = getBuiltInConnectorManifest(parsed.data.connectorId);
  if (!manifest) {
    return Response.json(
      { error: 'The AI provider is not installed.' },
      { status: 422 }
    );
  }
  try {
    return Response.json(
      await askSqliteTable(sqliteDb, {
        ...(await context.params),
        ...parsed.data,
        connectorVersion: manifest.version,
        userId: user.id,
      }),
      { status: 202 }
    );
  } catch (error) {
    if (error instanceof SqliteConnectorRevokedError) {
      return Response.json({ error: error.message }, { status: 422 });
    }
    return gridErrorResponse(error, request);
  }
}
