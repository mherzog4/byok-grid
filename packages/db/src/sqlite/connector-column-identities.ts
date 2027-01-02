import {
  connectorActionColumnConfigurationSchema,
  httpEnrichmentColumnConfigurationSchema,
} from '@byok-table/domain';
import { and, eq, isNull } from 'drizzle-orm';
import type { SqliteDatabase } from './client';
import { columns, connectorColumnPins, workspaceMembers } from './schema';

export interface SqliteConnectorColumnIdentity {
  actionId: string;
  artifactSha256: string | null;
  columnId: string;
  connectorId: string;
  connectorVersion: string;
  credentialId: string | null;
  manifestSha256: string | null;
  protocolVersion: '1.0' | '1.1' | '1.2';
  publisherKeyIds: readonly string[];
  registrySha256: string | null;
}

export async function listSqliteConnectorColumnIdentities(
  db: SqliteDatabase,
  scope: { tableId: string; userId: string; workspaceId: string }
): Promise<SqliteConnectorColumnIdentity[]> {
  const records = await db
    .select({
      columnId: columns.id,
      configuration: columns.configuration,
      pinArtifactSha256: connectorColumnPins.artifactSha256,
      pinConnectorVersion: connectorColumnPins.connectorVersion,
      pinManifestSha256: connectorColumnPins.manifestSha256,
      pinProtocolVersion: connectorColumnPins.protocolVersion,
      pinPublisherKeyIds: connectorColumnPins.publisherKeyIds,
      pinRegistrySha256: connectorColumnPins.registrySha256,
    })
    .from(columns)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, columns.workspaceId),
        eq(workspaceMembers.userId, scope.userId)
      )
    )
    .leftJoin(
      connectorColumnPins,
      and(
        eq(connectorColumnPins.columnId, columns.id),
        eq(connectorColumnPins.tableId, columns.tableId),
        eq(connectorColumnPins.workspaceId, columns.workspaceId)
      )
    )
    .where(
      and(
        eq(columns.kind, 'connector'),
        eq(columns.tableId, scope.tableId),
        eq(columns.workspaceId, scope.workspaceId),
        isNull(columns.archivedAt)
      )
    );

  return records.flatMap((record) => {
    const action = connectorActionColumnConfigurationSchema.safeParse(
      record.configuration
    );
    if (action.success) {
      return [
        projectIdentity(record, {
          actionId: action.data.actionId,
          artifactSha256: action.data.artifactSha256,
          connectorId: action.data.connectorId,
          connectorVersion: action.data.connectorVersion,
          credentialId: action.data.credentialId,
          manifestSha256: action.data.manifestSha256,
          protocolVersion: action.data.protocolVersion,
          publisherKeyIds: action.data.publisherKeyIds,
          registrySha256: action.data.registrySha256,
        }),
      ];
    }
    const http = httpEnrichmentColumnConfigurationSchema.safeParse(
      record.configuration
    );
    return http.success
      ? [
          projectIdentity(record, {
            actionId: http.data.actionId,
            artifactSha256: null,
            connectorId: http.data.connectorId,
            connectorVersion: http.data.connectorVersion,
            credentialId: http.data.credentialId,
            manifestSha256: http.data.manifestSha256,
            protocolVersion: http.data.protocolVersion,
            publisherKeyIds: [],
            registrySha256: null,
          }),
        ]
      : [];
  });
}

type IdentityRecord = Readonly<{
  columnId: string;
  pinArtifactSha256: string | null;
  pinConnectorVersion: string | null;
  pinManifestSha256: string | null;
  pinProtocolVersion: '1.0' | '1.1' | '1.2' | null;
  pinPublisherKeyIds: readonly string[] | null;
  pinRegistrySha256: string | null;
}>;

function projectIdentity(
  record: IdentityRecord,
  configuration: Omit<SqliteConnectorColumnIdentity, 'columnId'>
): SqliteConnectorColumnIdentity {
  if (record.pinConnectorVersion === null) {
    return { ...configuration, columnId: record.columnId };
  }
  return {
    ...configuration,
    artifactSha256: record.pinArtifactSha256,
    columnId: record.columnId,
    connectorVersion: record.pinConnectorVersion,
    manifestSha256: record.pinManifestSha256,
    protocolVersion: record.pinProtocolVersion ?? configuration.protocolVersion,
    publisherKeyIds: record.pinPublisherKeyIds ?? [],
    registrySha256: record.pinRegistrySha256,
  };
}
