import generatedCatalog from '../catalog/built-in-capabilities.json';
import { describe, expect, it } from 'vitest';
import {
  builtInConnectorCapabilities,
  builtInConnectorManifests,
  getBuiltInActionPolicy,
  getBuiltInCredentialSchema,
  listConnectorCapabilities,
  projectConnectorCapability,
  type InstalledSandboxConnector,
} from './index';

describe('built-in connector registry', () => {
  it('publishes executable-free manifests for installed connectors', () => {
    expect(builtInConnectorManifests.map((manifest) => manifest.id)).toEqual([
      'http',
      'hunter',
      'openai',
    ]);
    const serialized = JSON.stringify(builtInConnectorManifests);
    expect(serialized).not.toContain('execute');
    expect(serialized).not.toContain('hunter-secret');
  });

  it('publishes a deterministic capability catalog with canonical manifest hashes', () => {
    expect(builtInConnectorCapabilities).toEqual(generatedCatalog);
    expect(
      builtInConnectorCapabilities.map(({ id, manifestSha256 }) => ({
        id,
        manifestSha256,
      }))
    ).toEqual([
      { id: 'http', manifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/) },
      {
        id: 'hunter',
        manifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
      { id: 'openai', manifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/) },
    ]);
  });

  it('uses the built-in capability projection for runtime community manifests', () => {
    const manifest = {
      ...builtInConnectorManifests[1]!,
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

  it('keeps provider host policy in trusted definitions', () => {
    expect(getBuiltInActionPolicy('hunter', 'domain_search')).toEqual({
      hosts: ['api.hunter.io'],
      kind: 'fixed',
    });
    expect(getBuiltInActionPolicy('http', 'request')).toEqual({
      kind: 'runtime',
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
