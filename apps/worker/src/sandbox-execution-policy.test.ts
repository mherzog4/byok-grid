import { loadSandboxConnectorRegistry } from '@byok-table/connectors';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { requirePinnedSandboxConnector } from './sandbox-execution-policy';

const installed = loadSandboxConnectorRegistry(
  resolve(
    import.meta.dirname,
    '../../../examples/connectors/reference/registry.json'
  ),
  {
    allowUnsigned: false,
    trustedPublicKeys: {
      byok_grid_reference_2026:
        'd30d04cc80d66bff277650ce03561ed543a321921199f48de5c20355bb213e86',
    },
  }
);

describe('sandbox execution provenance', () => {
  it('resolves only the exact installed artifact bytes', () => {
    const connector = installed[0]!;
    expect(
      requirePinnedSandboxConnector(
        {
          artifactSha256: connector.artifact.sha256,
          connectorId: connector.manifest.id,
          connectorVersion: connector.manifest.version,
          publisherKeyIds: connector.publisherKeyIds,
          registrySha256: connector.registrySha256,
        },
        installed
      )
    ).toBe(connector);
  });

  it('rejects any mismatch in the pinned registry identity', () => {
    const connector = installed[0]!;
    const identity = {
      artifactSha256: connector.artifact.sha256,
      connectorId: connector.manifest.id,
      connectorVersion: connector.manifest.version,
      publisherKeyIds: connector.publisherKeyIds,
      registrySha256: connector.registrySha256,
    };
    for (const mismatch of [
      { artifactSha256: null },
      { artifactSha256: 'f'.repeat(64) },
      { registrySha256: 'e'.repeat(64) },
      { publisherKeyIds: ['other_publisher'] },
    ]) {
      expect(() =>
        requirePinnedSandboxConnector({ ...identity, ...mismatch }, installed)
      ).toThrow(/pinned registry identity/);
    }
  });
});
