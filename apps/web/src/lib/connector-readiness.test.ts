import {
  getBuiltInConnectorManifest,
  projectConnectorCapability,
  type ConnectorManifest,
} from '@byok-table/connectors';
import { describe, expect, it } from 'vitest';
import {
  projectConnectorColumnReadiness,
  projectConnectorReadiness,
} from './connector-readiness';

const manifest = {
  actions: [
    {
      cellOutput: { valueType: 'json' },
      description: 'Lookup a company.',
      hostPolicy: { hosts: ['api.example.test'], kind: 'fixed' },
      id: 'lookup',
      inputFields: [
        {
          description: 'Company domain.',
          key: 'domain',
          label: 'Domain',
          required: true,
          source: 'column',
        },
      ],
      inputSchema: {},
      name: 'Lookup',
      outputSchema: {},
      resultSemantics: { kind: 'always_match' },
    },
  ],
  category: 'data',
  credentialName: 'API key',
  credentialRequired: true,
  credentialSchema: {},
  description: 'Community lookup.',
  displayName: 'Community lookup',
  documentationUrl: 'https://example.test/docs',
  id: 'community_lookup',
  protocolVersion: '1.1',
  version: '1.2.3',
} satisfies ConnectorManifest;

const capability = projectConnectorCapability(manifest);
const communityConnector = {
  artifact: { path: '/private/plugin.wasm', sha256: 'a'.repeat(64) },
  catalog: true,
  credentialForm: null,
  manifest,
  publisherKeyIds: ['publisher-a'],
  registrySha256: 'b'.repeat(64),
} as const;

function project(
  overrides: Partial<Parameters<typeof projectConnectorReadiness>[0]> = {}
) {
  return projectConnectorReadiness({
    capabilities: [capability],
    communityConnectors: [communityConnector],
    communityWorkerHeartbeat: {
      observedAt: new Date('2026-01-01T00:00:00.000Z'),
      registrySha256: 'b'.repeat(64),
    },
    credentials: [
      {
        connectorId: manifest.id,
        createdAt: new Date(0),
        id: 'credential-1',
        lastUsedAt: null,
        name: 'Key',
        revokedAt: null,
      },
    ],
    expectedCommunityRegistrySha256: 'b'.repeat(64),
    now: new Date('2026-01-01T00:00:30.000Z'),
    revocations: [],
    sourceColumnCount: 1,
    workerHeartbeat: {
      observedAt: new Date('2026-01-01T00:00:00.000Z'),
      registrySha256: null,
    },
    ...overrides,
  })[0]!;
}

describe('connector readiness projection', () => {
  it('reports a configured action as ready', () => {
    expect(project()).toEqual({
      actionId: 'lookup',
      connectorId: 'community_lookup',
      ready: true,
      reasons: [],
    });
  });

  it('blocks community readiness when the installed registry digest is missing', () => {
    expect(
      project({
        communityConnectors: [{ ...communityConnector, registrySha256: null }],
      })
    ).toMatchObject({
      ready: false,
      reasons: ['community_runner_unavailable'],
    });
  });

  it('blocks community readiness when the web registry digest is missing', () => {
    expect(project({ expectedCommunityRegistrySha256: null })).toMatchObject({
      ready: false,
      reasons: ['community_runner_unavailable'],
    });
  });

  it('requires a fresh community heartbeat for the web registry digest', () => {
    for (const communityWorkerHeartbeat of [
      null,
      {
        observedAt: new Date('2025-12-31T23:59:00.000Z'),
        registrySha256: 'b'.repeat(64),
      },
      {
        observedAt: new Date('2026-01-01T00:00:00.000Z'),
        registrySha256: null,
      },
      {
        observedAt: new Date('2026-01-01T00:00:00.000Z'),
        registrySha256: 'c'.repeat(64),
      },
    ]) {
      expect(project({ communityWorkerHeartbeat })).toMatchObject({
        ready: false,
        reasons: ['community_runner_unavailable'],
      });
    }
  });

  it('ages a stale workflow heartbeat out of readiness', () => {
    expect(
      project({
        workerHeartbeat: {
          observedAt: new Date('2025-12-31T23:59:00.000Z'),
          registrySha256: null,
        },
      })
    ).toMatchObject({
      ready: false,
      reasons: ['worker_unavailable'],
    });
  });

  it('preserves dual-signature readiness until every signer is revoked', () => {
    const dualSigned = {
      ...communityConnector,
      publisherKeyIds: ['publisher-old', 'publisher-new'],
    };
    const publisherRevocation = (publisherKeyId: string, id: string) => ({
      createdAt: new Date(0),
      createdByUserId: null,
      id,
      liftedAt: null,
      liftedByUserId: null,
      reason: 'Publisher key incident.',
      target: { kind: 'publisher' as const, publisherKeyId },
      targetKey: `publisher:${publisherKeyId}`,
    });

    expect(
      project({
        communityConnectors: [dualSigned],
        revocations: [publisherRevocation('publisher-old', 'revocation-old')],
      })
    ).toMatchObject({ ready: true, reasons: [] });
    expect(
      project({
        communityConnectors: [dualSigned],
        revocations: [
          publisherRevocation('publisher-old', 'revocation-old'),
          publisherRevocation('publisher-new', 'revocation-new'),
        ],
      })
    ).toMatchObject({ ready: false, reasons: ['publisher_revoked'] });
  });

  it('projects old built-in versions and applies only matching version revocations', () => {
    const oldHunter = getBuiltInConnectorManifest('hunter', '1.0.0')!;
    const column = {
      actionId: 'domain_search',
      artifactSha256: null,
      columnId: 'column-old-hunter',
      connectorId: 'hunter',
      connectorVersion: '1.0.0',
      credentialId: 'hunter-credential',
      manifestSha256: projectConnectorCapability(oldHunter).manifestSha256,
      protocolVersion: '1.1' as const,
      publisherKeyIds: [],
      registrySha256: null,
    };
    const base = {
      columns: [column],
      communityConnectors: [],
      communityWorkerHeartbeat: null,
      credentials: [
        {
          connectorId: 'hunter',
          createdAt: new Date(0),
          id: 'hunter-credential',
          lastUsedAt: null,
          name: 'Hunter key',
          revokedAt: null,
        },
      ],
      now: new Date('2026-01-01T00:00:30.000Z'),
      workerHeartbeat: {
        observedAt: new Date('2026-01-01T00:00:00.000Z'),
        registrySha256: null,
      },
    };
    const versionRevocation = (connectorVersion: string) => ({
      createdAt: new Date(0),
      createdByUserId: null,
      id: `revocation-${connectorVersion}`,
      liftedAt: null,
      liftedByUserId: null,
      reason: 'Version incident response.',
      target: {
        connectorId: 'hunter',
        connectorVersion,
        kind: 'version' as const,
      },
      targetKey: `version:hunter@${connectorVersion}`,
    });

    expect(
      projectConnectorColumnReadiness({
        ...base,
        revocations: [versionRevocation('1.1.0')],
      })
    ).toEqual([expect.objectContaining({ ready: true, reasons: [] })]);
    expect(
      projectConnectorColumnReadiness({
        ...base,
        revocations: [versionRevocation('1.0.0')],
      })
    ).toEqual([
      expect.objectContaining({
        connectorVersion: '1.0.0',
        ready: false,
        reasons: ['version_revoked'],
      }),
    ]);
  });

  it('blocks a column when its exact pinned version is unavailable', () => {
    expect(
      projectConnectorColumnReadiness({
        columns: [
          {
            actionId: 'domain_search',
            artifactSha256: null,
            columnId: 'missing-version',
            connectorId: 'hunter',
            connectorVersion: '9.9.9',
            credentialId: null,
            manifestSha256: null,
            protocolVersion: '1.1',
            publisherKeyIds: [],
            registrySha256: null,
          },
        ],
        communityConnectors: [],
        communityWorkerHeartbeat: null,
        credentials: [],
        now: new Date('2026-01-01T00:00:30.000Z'),
        revocations: [],
        workerHeartbeat: {
          observedAt: new Date('2026-01-01T00:00:00.000Z'),
          registrySha256: null,
        },
      })
    ).toEqual([
      expect.objectContaining({
        ready: false,
        reasons: ['version_unavailable'],
      }),
    ]);
  });

  it('reports deterministic credential, input, runner, worker, and trust reasons', () => {
    expect(
      project({
        communityWorkerHeartbeat: null,
        credentials: [
          {
            connectorId: manifest.id,
            createdAt: new Date(0),
            id: 'credential-1',
            lastUsedAt: null,
            name: 'Old key',
            revokedAt: new Date(0),
          },
        ],
        revocations: [
          {
            createdAt: new Date(0),
            createdByUserId: null,
            id: 'revocation-1',
            liftedAt: null,
            liftedByUserId: null,
            reason: 'Incident response.',
            target: { artifactSha256: 'a'.repeat(64), kind: 'artifact' },
            targetKey: `artifact:${'a'.repeat(64)}`,
          },
        ],
        sourceColumnCount: 0,
        workerHeartbeat: null,
      })
    ).toMatchObject({
      ready: false,
      reasons: [
        'artifact_revoked',
        'community_runner_unavailable',
        'missing_input',
        'revoked_credential',
        'worker_unavailable',
      ],
    });
  });
});
