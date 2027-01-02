import {
  listConnectorCapabilities,
  loadSandboxConnectorRegistry,
} from '@byok-table/connectors';
import {
  getSqliteGridSnapshot,
  latestSqliteWorkerHeartbeat,
  listSqliteConnectorColumnIdentities,
  listSqliteCredentialMetadata,
  listSqliteWorkspaceConnectorRevocations,
  SqliteConnectorRevocationAccessError,
  SqliteCredentialAccessError,
  SqliteGridAccessError,
} from '@byok-table/db';
import {
  projectConnectorColumnReadiness,
  projectConnectorReadiness,
} from '@/lib/connector-readiness';
import { getApiUser } from '@/lib/grid-api';
import { unexpectedApiErrorResponse } from '@/lib/request-correlation';
import { sqliteDb } from '@/lib/sqlite-database';

interface RouteContext {
  params: Promise<{ workspaceId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  const tableId = new URL(request.url).searchParams.get('tableId');
  if (!tableId) {
    return Response.json({ error: 'tableId is required.' }, { status: 400 });
  }

  try {
    const { workspaceId } = await context.params;
    const communityConnectors = loadSandboxConnectorRegistry();
    const [
      credentials,
      grid,
      connectorColumns,
      revocations,
      workerHeartbeat,
      communityWorkerHeartbeat,
    ] = await Promise.all([
      listSqliteCredentialMetadata(sqliteDb, {
        userId: user.id,
        workspaceId,
      }),
      getSqliteGridSnapshot(sqliteDb, {
        tableId,
        userId: user.id,
        workspaceId,
      }),
      listSqliteConnectorColumnIdentities(sqliteDb, {
        tableId,
        userId: user.id,
        workspaceId,
      }),
      listSqliteWorkspaceConnectorRevocations(sqliteDb, {
        userId: user.id,
        workspaceId,
      }),
      latestSqliteWorkerHeartbeat(sqliteDb),
      latestSqliteWorkerHeartbeat(sqliteDb, 'community'),
    ]);
    const readiness = projectConnectorReadiness({
      capabilities: listConnectorCapabilities(communityConnectors),
      communityConnectors,
      communityWorkerHeartbeat,
      credentials,
      expectedCommunityRegistrySha256:
        communityConnectors.find(
          ({ registrySha256 }) => registrySha256 !== null
        )?.registrySha256 ?? null,
      now: new Date(),
      revocations,
      sourceColumnCount: grid.columns.filter(
        (column) => column.kind !== 'function'
      ).length,
      workerHeartbeat,
    });
    const columnReadiness = projectConnectorColumnReadiness({
      columns: connectorColumns,
      communityConnectors,
      communityWorkerHeartbeat,
      credentials,
      now: new Date(),
      revocations,
      workerHeartbeat,
    });
    return Response.json(
      { columnReadiness, readiness },
      { headers: { 'cache-control': 'private, no-store' } }
    );
  } catch (error) {
    if (
      error instanceof SqliteConnectorRevocationAccessError ||
      error instanceof SqliteCredentialAccessError ||
      error instanceof SqliteGridAccessError
    ) {
      return Response.json({ error: 'Not found.' }, { status: 404 });
    }
    return unexpectedApiErrorResponse('grid', error, request);
  }
}
