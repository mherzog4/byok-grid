import { loadSandboxConnectorRegistry } from '@byok-table/connectors';
import {
  latestSqliteWorkerHeartbeat,
  listSqliteConnectorColumnIdentities,
  listSqliteCredentialMetadata,
  listSqliteWorkspaceConnectorRevocations,
} from '@byok-table/db';
import { projectConnectorColumnReadiness } from './connector-readiness';
import { sqliteDb } from './sqlite-database';

export async function loadGridConnectorColumnReadiness(scope: {
  tableId: string;
  userId: string;
  workspaceId: string;
}) {
  const communityConnectors = loadSandboxConnectorRegistry();
  const [
    columns,
    credentials,
    revocations,
    workerHeartbeat,
    communityHeartbeat,
  ] = await Promise.all([
    listSqliteConnectorColumnIdentities(sqliteDb, scope),
    listSqliteCredentialMetadata(sqliteDb, scope),
    listSqliteWorkspaceConnectorRevocations(sqliteDb, scope),
    latestSqliteWorkerHeartbeat(sqliteDb),
    latestSqliteWorkerHeartbeat(sqliteDb, 'community'),
  ]);

  return projectConnectorColumnReadiness({
    columns,
    communityConnectors,
    communityWorkerHeartbeat: communityHeartbeat,
    credentials,
    now: new Date(),
    revocations,
    workerHeartbeat,
  });
}
