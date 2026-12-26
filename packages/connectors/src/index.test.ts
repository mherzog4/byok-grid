import generatedCatalog from '../catalog/built-in-capabilities.json';
import { describe, expect, it } from 'vitest';
import { builtInHttpConnectorIdentity } from './catalog';
import {
  builtInConnectorCapabilities,
  builtInConnectorManifests,
  connectorManifestSchema,
  getBuiltInActionPolicy,
  getBuiltInCredentialSchema,
  getConnectorManifest,
  getRollbackCompatibleConnectorIdentity,
  listConnectorCapabilities,
  projectConnectorCapability,
  type InstalledSandboxConnector,
} from './index';

describe('built-in connector registry', () => {
  it('publishes executable-free manifests for installed connectors', () => {
    expect(builtInConnectorManifests.map((manifest) => manifest.id)).toEqual([
      'http',
      'hubspot',
      'hunter',
      'openai',
      'anthropic',
      'openrouter',
      'demo',
    ]);
    for (const manifest of builtInConnectorManifests) {
      expect(connectorManifestSchema.parse(manifest)).toEqual(manifest);
    }
    const serialized = JSON.stringify(builtInConnectorManifests);
    expect(serialized).not.toContain('execute');
    expect(serialized).not.toContain('hunter-secret');
  });

  it('publishes a deterministic capability catalog with canonical manifest hashes', () => {
    expect(builtInConnectorCapabilities).toEqual(generatedCatalog);
    const http = builtInConnectorCapabilities.find(({ id }) => id === 'http');
    expect(builtInHttpConnectorIdentity).toEqual({
      connectorId: http?.id,
      connectorVersion: http?.version,
      manifestSha256: http?.manifestSha256,
      protocolVersion: http?.protocolVersion,
    });
    expect(builtInHttpConnectorIdentity.manifestSha256).toMatch(
      /^[0-9a-f]{64}$/
    );
    expect(
      builtInConnectorCapabilities.map(({ id, manifestSha256 }) => ({
        id,
        manifestSha256,
      }))
    ).toEqual([
      {
        id: 'anthropic',
        manifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
      { id: 'demo', manifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/) },
      { id: 'http', manifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/) },
      {
        id: 'hubspot',
        manifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
      {
        id: 'hunter',
        manifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
      { id: 'openai', manifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/) },
      {
        id: 'openrouter',
        manifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
    ]);
  });

  it('uses the built-in capability projection for runtime community manifests', () => {
    const manifest = {
      ...builtInConnectorManifests.find(({ id }) => id === 'hunter')!,
      id: 'community_hunter',
    };
    const installed = {
      artifact: { path: './community.wasm', sha256: 'a'.repeat(64) },
      catalog: true,
      credentialForm: null,
      manifest,
      publisherKeyIds: [],
      registrySha256: null,
    } satisfies InstalledSandboxConnector;
    expect(listConnectorCapabilities([installed]).at(-1)).toEqual(
      projectConnectorCapability(manifest)
    );
  });

  it('keeps historical Hunter manifests digest-resolvable without new inputs', () => {
    expect(
      [
        ['http', '1.0.0'],
        ['hunter', '1.0.0'],
        ['openai', '1.0.0'],
      ].map(([id, version]) => getConnectorManifest(id!, version!))
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ protocolVersion: '1.1' }),
      ])
    );
    expect(getConnectorManifest('hubspot', '1.1.0')).toBeUndefined();

    const hunter100 = getConnectorManifest('hunter', '1.0.0');
    const hunter110 = getConnectorManifest('hunter', '1.1.0');
    const hunter120 = getConnectorManifest('hunter');
    expect(hunter100?.actions[0]?.resultSemantics).toEqual({
      kind: 'always_match',
    });
    expect(hunter110?.actions[0]?.resultSemantics).toEqual({
      itemsPath: ['data', 'emails'],
      kind: 'collection',
      totalCountPath: ['meta', 'results'],
    });
    expect(hunter100?.actions[0]?.inputFields).not.toContainEqual(
      expect.objectContaining({ key: 'limit' })
    );
    expect(hunter110?.actions[0]?.inputFields).not.toContainEqual(
      expect.objectContaining({ key: 'limit' })
    );
    expect(hunter120).toMatchObject({ version: '1.2.0' });
    expect(hunter120?.actions[0]?.inputFields).toContainEqual(
      expect.objectContaining({ key: 'limit' })
    );
    expect(
      hunter100 && projectConnectorCapability(hunter100).manifestSha256
    ).toBe('58b448789b8e9969049fb9c50411ea0f32dc4bcabd82f0b87fbf15e4419d3818');
    expect(
      hunter110 && projectConnectorCapability(hunter110).manifestSha256
    ).toBe('8157f1262e75d3986573fe4af625deb43198696dbfca12c051b145460eece1bd');
  });

  it('blocks rollback-safe creation without a previous executable built-in', () => {
    expect(
      getRollbackCompatibleConnectorIdentity({
        id: 'hunter',
        protocolVersion: '1.2',
        version: '1.2.0',
      })
    ).toEqual({ protocolVersion: '1.1', version: '1.0.0' });
    expect(
      getRollbackCompatibleConnectorIdentity({
        id: 'hubspot',
        protocolVersion: '1.2',
        version: '1.2.0',
      })
    ).toBeUndefined();
  });

  it('keeps provider host policy in trusted definitions', () => {
    expect(getBuiltInActionPolicy('hunter', 'domain_search')).toEqual({
      hosts: ['api.hunter.io'],
      kind: 'fixed',
    });
    expect(getBuiltInActionPolicy('http', 'request')).toEqual({
      kind: 'runtime',
    });
    expect(getBuiltInActionPolicy('hubspot', 'update_contact')).toEqual({
      hosts: ['api.hubapi.com'],
      kind: 'fixed',
    });
    expect(getBuiltInActionPolicy('openai', 'generate_text')).toEqual({
      hosts: ['api.openai.com'],
      kind: 'fixed',
    });
  });

  it('resolves connector-specific credential schemas', () => {
    expect(
      getBuiltInCredentialSchema('hubspot')?.safeParse({
        accessToken: 'test-private-app-token-123',
      }).success
    ).toBe(true);
    expect(
      getBuiltInCredentialSchema('hunter')?.safeParse({ apiKey: 'key' }).success
    ).toBe(true);
    expect(getBuiltInCredentialSchema('unknown')).toBeUndefined();
    expect(
      getBuiltInCredentialSchema('openai')?.safeParse({ apiKey: 'key' }).success
    ).toBe(true);
  });
});
