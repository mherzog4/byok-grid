import type {
  ConnectorCapability,
  InstalledSandboxConnector,
} from '@byok-grid/connectors';
import type {
  SqliteConnectorRevocationSummary,
  SqliteCredentialMetadata,
} from '@byok-grid/db';

export type ConnectorReadinessReason =
  | 'artifact_revoked'
  | 'community_runner_unavailable'
  | 'connector_revoked'
  | 'host_policy_requires_runtime_input'
  | 'missing_credential'
  | 'missing_input'
  | 'publisher_revoked'
  | 'revoked_credential'
  | 'version_revoked'
  | 'worker_unavailable';

export interface ConnectorActionReadiness {
  actionId: string;
  connectorId: string;
  ready: boolean;
  reasons: ConnectorReadinessReason[];
}

export function projectConnectorReadiness(input: {
  capabilities: readonly ConnectorCapability[];
  communityConnectors: readonly InstalledSandboxConnector[];
  communityWorkerHeartbeat: Date | null;
  credentials: readonly SqliteCredentialMetadata[];
  now: Date;
  revocations: readonly SqliteConnectorRevocationSummary[];
  sourceColumnCount: number;
  workerHeartbeat: Date | null;
}): ConnectorActionReadiness[] {
  const activeRevocations = input.revocations.filter((item) => !item.liftedAt);
  const heartbeatFresh = heartbeatIsFresh(input.workerHeartbeat, input.now);
  const communityRunnerAvailable = heartbeatIsFresh(
    input.communityWorkerHeartbeat,
    input.now
  );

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
        (!community.registrySha256 || !communityRunnerAvailable)
      ) {
        reasons.add('community_runner_unavailable');
      }
      if (!heartbeatFresh) reasons.add('worker_unavailable');
      for (const revocation of activeRevocations) {
        const target = revocation.target;
        if (
          target.kind === 'connector' &&
          target.connectorId === capability.id
        ) {
          reasons.add('connector_revoked');
        }
        if (
          target.kind === 'version' &&
          target.connectorId === capability.id &&
          target.connectorVersion === capability.version
        ) {
          reasons.add('version_revoked');
        }
        if (
          target.kind === 'artifact' &&
          community?.artifact.sha256 === target.artifactSha256
        ) {
          reasons.add('artifact_revoked');
        }
        if (
          target.kind === 'publisher' &&
          community?.publisherKeyIds.includes(target.publisherKeyId)
        ) {
          reasons.add('publisher_revoked');
        }
      }
      const orderedReasons = [...reasons].sort();
      return {
        actionId: action.id,
        connectorId: capability.id,
        ready: orderedReasons.length === 0,
        reasons: orderedReasons,
      };
    });
  });
}

function heartbeatIsFresh(heartbeat: Date | null, now: Date): boolean {
  return heartbeat !== null && now.getTime() - heartbeat.getTime() <= 45_000;
}
