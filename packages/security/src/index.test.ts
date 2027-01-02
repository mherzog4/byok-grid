import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  decryptCredential,
  decryptSourceCursor,
  encryptCredential,
  encryptSourceCursor,
  generateWorkspaceKey,
  parseMasterKey,
  parseMasterKeyRing,
  projectRedactedRunEvidence,
  rewrapWorkspaceKey,
  unwrapWorkspaceKey,
  unwrapWorkspaceKeyFromRing,
} from './index';

describe('redacted run evidence', () => {
  it('projects only allowlisted identity and bounded evidence fields', () => {
    const evidence = projectRedactedRunEvidence({
      actionId: 'domain_search',
      allowedHosts: ['internal.example.test'],
      artifactSha256: 'a'.repeat(64),
      attempt: 2,
      connectorId: 'community_enricher',
      connectorVersion: '1.2.3',
      credentialId: 'api-key-secret',
      errorCode: 'upstream',
      errorMessage:
        'Community error for person@example.test with Bearer secret-token',
      evidence: {
        limitations: [
          'provider_usage_unavailable',
          'person@example.test Bearer secret-token',
        ],
        usage: { providerUnits: null },
        verifiedCommunityIdentity: {
          artifactSha256: 'a'.repeat(64),
          publisherKeyIds: ['publisher-a'],
          registrySha256: 'c'.repeat(64),
        },
        version: 1,
      },
      finishedAt: new Date('2026-01-02T03:04:05.000Z'),
      id: 'run-1',
      input: { email: 'person@example.test', token: 'api-key-secret' },
      inputFingerprint: 'low-entropy-input-hash',
      manifestSha256: 'b'.repeat(64),
      observedAt: new Date('2026-01-02T03:04:05.000Z'),
      output: { authorization: 'Bearer secret-token' },
      protocolVersion: '1.1',
      publisherKeyIds: ['publisher-a'],
      registrySha256: 'c'.repeat(64),
      resultOutcome: 'terminal_failure',
      runtimeUrl: 'http://127.0.0.1:4318/private',
      startedAt: new Date('2026-01-02T03:04:00.000Z'),
      status: 'failed',
    });
    const serialized = JSON.stringify(evidence);

    expect(evidence).toMatchObject({
      actionId: 'domain_search',
      connectorId: 'community_enricher',
      identity: {
        artifactSha256: 'a'.repeat(64),
        pinning: 'pinned',
        publisherKeyIds: ['publisher-a'],
        registrySha256: 'c'.repeat(64),
      },
      limitations: ['provider_usage_unavailable'],
      outcome: 'terminal_failure',
      status: 'failed',
      version: 1,
    });
    for (const sentinel of [
      'api-key-secret',
      'person@example.test',
      '127.0.0.1',
      'authorization',
      'Bearer',
      'Community error',
      'low-entropy-input-hash',
      'internal.example.test',
    ]) {
      expect(serialized).not.toContain(sentinel);
    }
  });

  it('omits queued community provenance that the runner did not verify', () => {
    expect(
      projectRedactedRunEvidence({
        actionId: 'lookup',
        artifactSha256: 'a'.repeat(64),
        attempt: 0,
        connectorId: 'community_enricher',
        connectorVersion: '1.2.3',
        errorCode: null,
        evidence: null,
        finishedAt: null,
        id: 'queued-run',
        manifestSha256: 'b'.repeat(64),
        observedAt: null,
        protocolVersion: '1.2',
        publisherKeyIds: ['publisher-a'],
        registrySha256: 'c'.repeat(64),
        resultOutcome: null,
        startedAt: null,
        status: 'queued',
      })
    ).toMatchObject({
      identity: {
        artifactSha256: null,
        pinning: 'partially_pinned',
        publisherKeyIds: [],
        registrySha256: null,
      },
      limitations: ['partially_pinned'],
    });
  });

  it('does not call mismatched community registry or publisher evidence pinned', () => {
    expect(
      projectRedactedRunEvidence({
        actionId: 'lookup',
        artifactSha256: 'a'.repeat(64),
        attempt: 1,
        connectorId: 'community_enricher',
        connectorVersion: '1.2.3',
        errorCode: 'upstream',
        evidence: {
          limitations: [],
          usage: null,
          verifiedCommunityIdentity: {
            artifactSha256: 'a'.repeat(64),
            publisherKeyIds: ['publisher-b'],
            registrySha256: 'd'.repeat(64),
          },
          version: 1,
        },
        finishedAt: new Date('2026-01-02T03:04:05.000Z'),
        id: 'failed-run',
        manifestSha256: 'b'.repeat(64),
        observedAt: new Date('2026-01-02T03:04:05.000Z'),
        protocolVersion: '1.2',
        publisherKeyIds: ['publisher-a'],
        registrySha256: 'c'.repeat(64),
        resultOutcome: 'provider_unavailable',
        startedAt: new Date('2026-01-02T03:04:00.000Z'),
        status: 'failed',
      })
    ).toMatchObject({
      identity: { pinning: 'partially_pinned' },
      limitations: ['partially_pinned'],
    });
  });

  it('labels waterfall plans without a frozen digest as partially pinned', () => {
    expect(
      projectRedactedRunEvidence({
        actionId: 'execute',
        artifactSha256: null,
        attempt: 1,
        connectorId: 'http_waterfall',
        connectorVersion: '1.0.0',
        errorCode: null,
        evidence: null,
        finishedAt: null,
        id: 'waterfall-run',
        manifestSha256: null,
        observedAt: null,
        protocolVersion: '1.1',
        publisherKeyIds: [],
        registrySha256: null,
        resultOutcome: null,
        startedAt: null,
        status: 'queued',
      })
    ).toMatchObject({
      identity: { pinning: 'partially_pinned' },
      limitations: ['partially_pinned', 'synthetic_manifest_unavailable'],
    });
  });

  it('labels historical rows without recorded identity as legacy unpinned', () => {
    expect(
      projectRedactedRunEvidence({
        actionId: 'request',
        artifactSha256: null,
        attempt: 1,
        connectorId: 'http',
        connectorVersion: '1.0.0',
        errorCode: null,
        evidence: null,
        finishedAt: null,
        id: 'old-run',
        manifestSha256: null,
        observedAt: null,
        protocolVersion: null,
        publisherKeyIds: [],
        registrySha256: null,
        resultOutcome: null,
        startedAt: null,
        status: 'succeeded',
      })
    ).toMatchObject({
      identity: { pinning: 'legacy_unpinned' },
      limitations: ['legacy_unpinned'],
    });
  });
});

describe('workspace envelope encryption', () => {
  it('keeps the persisted AES-GCM context prefix stable across the rebrand', async () => {
    const source = await readFile(
      new URL('./index.ts', import.meta.url),
      'utf8'
    );
    expect(source).toContain('byok-grid:v1:workspace:');
    expect(source).not.toContain('byok-table:v1:workspace:');
  });

  it('round-trips a credential only with its authenticated identifiers', () => {
    const workspaceId = randomUUID();
    const credentialId = randomUUID();
    const masterKey = parseMasterKey(
      'test-v1',
      randomBytes(32).toString('base64')
    );
    const wrapped = generateWorkspaceKey(workspaceId, masterKey);
    const workspaceKey = unwrapWorkspaceKey(workspaceId, wrapped, masterKey);
    const encrypted = encryptCredential(
      workspaceId,
      credentialId,
      workspaceKey,
      {
        token: 'secret-token',
      }
    );

    expect(
      decryptCredential(workspaceId, credentialId, workspaceKey, encrypted)
    ).toEqual({ token: 'secret-token' });
    expect(encrypted.ciphertext).not.toContain('secret-token');
  });

  it('rejects moving ciphertext to another workspace or credential', () => {
    const workspaceId = randomUUID();
    const credentialId = randomUUID();
    const masterKey = parseMasterKey(
      'test-v1',
      randomBytes(32).toString('base64')
    );
    const wrapped = generateWorkspaceKey(workspaceId, masterKey);
    const workspaceKey = unwrapWorkspaceKey(workspaceId, wrapped, masterKey);
    const encrypted = encryptCredential(
      workspaceId,
      credentialId,
      workspaceKey,
      {
        token: 'secret-token',
      }
    );

    expect(() =>
      decryptCredential(randomUUID(), credentialId, workspaceKey, encrypted)
    ).toThrow();
    expect(() =>
      decryptCredential(workspaceId, randomUUID(), workspaceKey, encrypted)
    ).toThrow();
    expect(() =>
      unwrapWorkspaceKey(randomUUID(), wrapped, masterKey)
    ).toThrow();
  });

  it('rejects malformed master keys', () => {
    expect(() => parseMasterKey('test-v1', 'not-a-key')).toThrow(
      /exactly 32 bytes/
    );
    expect(() =>
      parseMasterKey('unsafe\nkey', randomBytes(32).toString('base64'))
    ).toThrow(/non-control/);
  });

  it('reads an old workspace key during a bounded rotation overlap', () => {
    const workspaceId = randomUUID();
    const oldEncoded = randomBytes(32).toString('base64');
    const currentEncoded = randomBytes(32).toString('base64');
    const oldKey = parseMasterKey('old-v1', oldEncoded);
    const masterKeys = parseMasterKeyRing(
      'current-v2',
      currentEncoded,
      JSON.stringify({ 'old-v1': oldEncoded })
    );
    const wrapped = generateWorkspaceKey(workspaceId, oldKey);

    const workspaceKey = unwrapWorkspaceKeyFromRing(
      workspaceId,
      wrapped,
      masterKeys
    );
    const rewrapped = rewrapWorkspaceKey(workspaceId, wrapped, masterKeys);
    const rewrappedWorkspaceKey = unwrapWorkspaceKey(
      workspaceId,
      rewrapped,
      masterKeys.current
    );

    expect(rewrapped.keyId).toBe('current-v2');
    expect(rewrappedWorkspaceKey).toEqual(workspaceKey);
    workspaceKey.fill(0);
    rewrappedWorkspaceKey.fill(0);
  });

  it('rejects ambiguous, excessive, and unavailable keyring entries', () => {
    const currentEncoded = randomBytes(32).toString('base64');
    expect(() =>
      parseMasterKeyRing(
        'current-v2',
        currentEncoded,
        JSON.stringify({ 'current-v2': currentEncoded })
      )
    ).toThrow(/must not be repeated/);
    expect(() =>
      parseMasterKeyRing(
        'current-v2',
        currentEncoded,
        JSON.stringify({ 'old-alias': currentEncoded })
      )
    ).toThrow(/must not be assigned to multiple IDs/);
    expect(() =>
      parseMasterKeyRing(
        'current-v2',
        currentEncoded,
        JSON.stringify(
          Object.fromEntries(
            Array.from({ length: 9 }, (_, index) => [
              `old-${index}`,
              randomBytes(32).toString('base64'),
            ])
          )
        )
      )
    ).toThrow(/At most 8/);

    const workspaceId = randomUUID();
    const unavailable = generateWorkspaceKey(
      workspaceId,
      parseMasterKey('missing-v1', randomBytes(32).toString('base64'))
    );
    expect(() =>
      unwrapWorkspaceKeyFromRing(
        workspaceId,
        unavailable,
        parseMasterKeyRing('current-v2', currentEncoded)
      )
    ).toThrow('The required master key is not available.');
  });

  it('encrypts pagination cursors with source-run-specific context', () => {
    const workspaceId = randomUUID();
    const sourceRunId = randomUUID();
    const masterKey = parseMasterKey(
      'test-v1',
      randomBytes(32).toString('base64')
    );
    const workspaceKey = unwrapWorkspaceKey(
      workspaceId,
      generateWorkspaceKey(workspaceId, masterKey),
      masterKey
    );
    const encrypted = encryptSourceCursor(
      workspaceId,
      sourceRunId,
      workspaceKey,
      'opaque-next-page'
    );
    expect(
      decryptSourceCursor(workspaceId, sourceRunId, workspaceKey, encrypted)
    ).toBe('opaque-next-page');
    expect(encrypted.ciphertext).not.toContain('opaque-next-page');
    expect(() =>
      decryptSourceCursor(workspaceId, randomUUID(), workspaceKey, encrypted)
    ).toThrow();
  });
});
