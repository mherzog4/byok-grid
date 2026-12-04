import { projectConnectorCapability } from '@byok-grid/connectors';
import type { ConnectorManifest } from '@byok-grid/connectors';
import { describe, expect, it } from 'vitest';
import { projectConnectorReadiness } from './connector-readiness';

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
    communityWorkerHeartbeat: new Date('2026-01-01T00:00:00.000Z'),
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
    now: new Date('2026-01-01T00:00:30.000Z'),
    revocations: [],
    sourceColumnCount: 1,
    workerHeartbeat: new Date('2026-01-01T00:00:00.000Z'),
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

  it('ages stale workflow and community runner heartbeats out of readiness', () => {
    expect(
      project({
        communityWorkerHeartbeat: new Date('2025-12-31T23:59:00.000Z'),
        workerHeartbeat: new Date('2025-12-31T23:59:00.000Z'),
      })
    ).toMatchObject({
      ready: false,
      reasons: ['community_runner_unavailable', 'worker_unavailable'],
    });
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
