import {
  getBuiltInConnectorManifest,
  getConnectorManifest,
  getSandboxConnector,
  projectConnectorCapability,
  type ConnectorCapability,
  type InstalledSandboxConnector,
} from '@byok-table/connectors';
import type {
  SqliteConnectorColumnIdentity,
  SqliteConnectorRevocationSummary,
  SqliteCredentialMetadata,
} from '@byok-table/db';
import { matchingConnectorRevocations } from '@byok-table/domain';

export type ConnectorReadinessReason =
  | 'artifact_revoked'
  | 'artifact_unavailable'
  | 'community_runner_unavailable'
  | 'connector_revoked'
  | 'host_policy_requires_runtime_input'
  | 'missing_credential'
  | 'missing_input'
  | 'publisher_revoked'
  | 'revoked_credential'
  | 'version_revoked'
  | 'version_unavailable'
  | 'worker_unavailable';

export interface ConnectorActionReadiness {
  actionId: string;
  connectorId: string;
  ready: boolean;
  reasons: ConnectorReadinessReason[];
}

export interface ConnectorColumnReadiness {
  columnId: string;
  connectorId: string;
  connectorVersion: string;
  ready: boolean;
  reasons: ConnectorReadinessReason[];
}

export function projectConnectorReadiness(input: {
  capabilities: readonly ConnectorCapability[];
  communityConnectors: readonly InstalledSandboxConnector[];
  communityWorkerHeartbeat: WorkerHeartbeat | null;
  credentials: readonly SqliteCredentialMetadata[];
  expectedCommunityRegistrySha256: string | null;
  now: Date;
  revocations: readonly SqliteConnectorRevocationSummary[];
  sourceColumnCount: number;
  workerHeartbeat: WorkerHeartbeat | null;
}): ConnectorActionReadiness[] {
  const activeRevocations = input.revocations.filter((item) => !item.liftedAt);
  const heartbeatFresh = heartbeatIsFresh(input.workerHeartbeat, input.now);
  const communityRunnerAvailable =
    input.expectedCommunityRegistrySha256 !== null &&
    heartbeatIsFresh(input.communityWorkerHeartbeat, input.now) &&
    input.communityWorkerHeartbeat?.registrySha256 ===
      input.expectedCommunityRegistrySha256;

  return input.capabilities.flatMap((capability) => {
    const community = input.communityConnectors.find(
      ({ manifest }) =>
        manifest.id === capability.id && manifest.version === capability.version
    );
    const credentials = input.credentials.filter(
      ({ connectorId }) => connectorId === capability.id
    );
    return capability.actions.map((action) => {
      const reasons = new Set<ConnectorReadinessReason>();
      if (capability.credentialRequired) {
        if (credentials.some(({ revokedAt }) => revokedAt === null)) {
          // An active credential satisfies readiness without exposing its identity.
        } else if (credentials.length > 0) {
          reasons.add('revoked_credential');
        } else {
          reasons.add('missing_credential');
        }
      }
      if (
        action.inputFields.some(
          (field) => field.required && field.source === 'column'
        ) &&
        input.sourceColumnCount === 0
      ) {
        reasons.add('missing_input');
      }
      if (action.hostPolicy.kind === 'runtime') {
        reasons.add('host_policy_requires_runtime_input');
      }
      if (
        community &&
        (community.registrySha256 !== input.expectedCommunityRegistrySha256 ||
          !communityRunnerAvailable)
      ) {
        reasons.add('community_runner_unavailable');
      }
      if (!heartbeatFresh) reasons.add('worker_unavailable');
      for (const { target } of matchingConnectorRevocations(
        {
          artifactSha256: community?.artifact.sha256 ?? null,
          connectorId: capability.id,
          connectorVersion: capability.version,
          publisherKeyIds: community?.publisherKeyIds ?? [],
        },
        activeRevocations
      )) {
        if (target.kind === 'connector') reasons.add('connector_revoked');
        if (target.kind === 'version') reasons.add('version_revoked');
        if (target.kind === 'artifact') reasons.add('artifact_revoked');
        if (target.kind === 'publisher') reasons.add('publisher_revoked');
      }
      const orderedReasons = [...reasons].sort((left, right) =>
        left.localeCompare(right)
      );
      return {
        actionId: action.id,
        connectorId: capability.id,
        ready: orderedReasons.length === 0,
        reasons: orderedReasons,
      };
    });
  });
}

export function projectConnectorColumnReadiness(input: {
  columns: readonly SqliteConnectorColumnIdentity[];
  communityConnectors: readonly InstalledSandboxConnector[];
  communityWorkerHeartbeat: WorkerHeartbeat | null;
  credentials: readonly SqliteCredentialMetadata[];
  now: Date;
  revocations: readonly SqliteConnectorRevocationSummary[];
  workerHeartbeat: WorkerHeartbeat | null;
}): ConnectorColumnReadiness[] {
  const activeRevocations = input.revocations.filter((item) => !item.liftedAt);
  const heartbeatFresh = heartbeatIsFresh(input.workerHeartbeat, input.now);

  return input.columns.map((column) => {
    const reasons = new Set<ConnectorReadinessReason>();
    const manifest = getConnectorManifest(
      column.connectorId,
      column.connectorVersion,
      input.communityConnectors
    );
    const action = manifest?.actions.find(
      (candidate) => candidate.id === column.actionId
    );
    if (!manifest || !action) reasons.add('version_unavailable');

    const builtIn = getBuiltInConnectorManifest(
      column.connectorId,
      column.connectorVersion
    );
    const community = getSandboxConnector(
      column.connectorId,
      column.connectorVersion,
      input.communityConnectors
    );
    if (manifest && column.manifestSha256) {
      if (
        projectConnectorCapability(manifest).manifestSha256 !==
        column.manifestSha256
      ) {
        reasons.add('artifact_unavailable');
      }
    }
    if (!builtIn && manifest) {
      if (
        !community ||
        column.artifactSha256 === null ||
        community.artifact.sha256 !== column.artifactSha256 ||
        community.registrySha256 !== column.registrySha256 ||
        [...community.publisherKeyIds]
          .sort((left, right) => left.localeCompare(right))
          .join('\n') !==
          [...column.publisherKeyIds]
            .sort((left, right) => left.localeCompare(right))
            .join('\n')
      ) {
        reasons.add('artifact_unavailable');
      } else if (
        !heartbeatIsFresh(input.communityWorkerHeartbeat, input.now) ||
        input.communityWorkerHeartbeat?.registrySha256 !== column.registrySha256
      ) {
        reasons.add('community_runner_unavailable');
      }
    }

    if (manifest?.credentialRequired) {
      const credential = input.credentials.find(
        (candidate) => candidate.id === column.credentialId
      );
      if (!credential) reasons.add('missing_credential');
      else if (credential.revokedAt) reasons.add('revoked_credential');
    }
    if (!heartbeatFresh) reasons.add('worker_unavailable');
    for (const { target } of matchingConnectorRevocations(
      {
        artifactSha256: column.artifactSha256,
        connectorId: column.connectorId,
        connectorVersion: column.connectorVersion,
        publisherKeyIds: column.publisherKeyIds,
      },
      activeRevocations
    )) {
      if (target.kind === 'connector') reasons.add('connector_revoked');
      if (target.kind === 'version') reasons.add('version_revoked');
      if (target.kind === 'artifact') reasons.add('artifact_revoked');
      if (target.kind === 'publisher') reasons.add('publisher_revoked');
    }

    const orderedReasons = [...reasons].sort((left, right) =>
      left.localeCompare(right)
    );
    return {
      columnId: column.columnId,
      connectorId: column.connectorId,
      connectorVersion: column.connectorVersion,
      ready: orderedReasons.length === 0,
      reasons: orderedReasons,
    };
  });
}

type WorkerHeartbeat = Readonly<{
  observedAt: Date;
  registrySha256: string | null;
}>;

function heartbeatIsFresh(
  heartbeat: WorkerHeartbeat | null,
  now: Date
): boolean {
  return (
    heartbeat !== null &&
    now.getTime() - heartbeat.observedAt.getTime() <= 45_000
  );
}
