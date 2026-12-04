import { readApiJsonBody } from '@/lib/request-body';
import {
  getBuiltInConnectorManifest,
  projectConnectorCapability,
} from '@byok-grid/connectors';
import { createSqliteHttpEnrichmentColumn } from '@byok-grid/db';
import { enrichmentErrorResponse } from '@/lib/enrichment-api';
import { getApiUser } from '@/lib/grid-api';
import { sqliteDb } from '@/lib/sqlite-database';
import { z } from 'zod';

const createColumnSchema = z.object({
  baseUrl: z.url(),
  credentialId: z.uuid().nullable(),
  inputColumnId: z.uuid(),
  name: z.string().min(1).max(120),
  queryParameter: z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/),
  runMode: z.enum(['manual', 'on_change']).default('manual'),
});

interface RouteContext {
  params: Promise<{ tableId: string; workspaceId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });

  const body = await readApiJsonBody(request);
  if (body instanceof Response) return body;
  const parsed = createColumnSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'The column configuration is invalid.' },
      { status: 400 }
    );
  }

  try {
    const { tableId, workspaceId } = await context.params;
    const manifest = getBuiltInConnectorManifest('http');
    if (!manifest) throw new Error('The HTTP connector manifest is missing.');
    return Response.json(
      await createSqliteHttpEnrichmentColumn(sqliteDb, {
        ...parsed.data,
        connectorVersion: manifest.version,
        manifestSha256: projectConnectorCapability(manifest).manifestSha256,
        tableId,
        userId: user.id,
        workspaceId,
      }),
      { status: 201 }
    );
  } catch (error) {
    return enrichmentErrorResponse(error, request);
  }
}
