import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { z } from 'zod';

const exportedRunLimitationSchema = z.enum(['provider_usage_unavailable']);

const runOutcomeSchema = z.enum([
  'match',
  'no_match',
  'partial',
  'provider_unavailable',
  'retryable_failure',
  'terminal_failure',
  'unknown',
]);

const safeRunEvidenceInputSchema = z.object({
  actionId: z.string().min(1).max(64),
  artifactSha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
  attempt: z.number().int().nonnegative(),
  connectorId: z.string().min(1).max(64),
  connectorVersion: z.string().min(1).max(128),
  errorCode: z.string().min(1).max(80).nullable(),
  evidence: z
    .object({
      limitations: z.array(z.string().min(1).max(120)).max(16).default([]),
      verifiedCommunityIdentity: z
        .object({
          artifactSha256: z.string().regex(/^[0-9a-f]{64}$/),
          publisherKeyIds: z.array(z.string().min(1).max(64)).max(32),
          registrySha256: z
            .string()
            .regex(/^[0-9a-f]{64}$/)
            .nullable(),
        })
        .nullable()
        .default(null),
      usage: z
        .object({
          kind: z.enum(['request_attempt_count', 'token_count']).optional(),
          providerUnits: z.number().int().nonnegative().nullable(),
        })
        .nullable()
        .default(null),
      version: z.literal(1),
    })
    .nullable(),
  finishedAt: z.coerce.date().nullable(),
  id: z.string().min(1).max(128),
  manifestSha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
  observedAt: z.coerce.date().nullable(),
  protocolVersion: z.string().min(1).max(32).nullable(),
  publisherKeyIds: z.array(z.string().min(1).max(64)).max(32),
  registrySha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
  resultOutcome: runOutcomeSchema.nullable(),
  startedAt: z.coerce.date().nullable(),
  status: z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled']),
});

export type RedactedRunEvidence = ReturnType<typeof projectRedactedRunEvidence>;

export function projectRedactedRunEvidence(input: unknown) {
  const run = safeRunEvidenceInputSchema.parse(input);
  const limitations = new Set<
    | 'legacy_unpinned'
    | 'partially_pinned'
    | 'provider_usage_unavailable'
    | 'synthetic_manifest_unavailable'
  >(
    (run.evidence?.limitations ?? []).flatMap((limitation) => {
      const parsed = exportedRunLimitationSchema.safeParse(limitation);
      return parsed.success ? [parsed.data] : [];
    })
  );
  const verifiedCommunityIdentity =
    run.evidence?.verifiedCommunityIdentity ?? null;
  const syntheticManifestUnavailable =
    run.connectorId === 'http_waterfall' &&
    Boolean(run.protocolVersion) &&
    !run.manifestSha256;
  const legacyUnpinned =
    !run.protocolVersion ||
    (!run.manifestSha256 && !syntheticManifestUnavailable);
  const communityIdentityRequired =
    run.artifactSha256 !== null ||
    run.registrySha256 !== null ||
    run.publisherKeyIds.length > 0;
  const expectedPublisherKeyIds = [...run.publisherKeyIds].sort();
  const verifiedPublisherKeyIds = [
    ...(verifiedCommunityIdentity?.publisherKeyIds ?? []),
  ].sort();
  const communityIdentityVerified =
    !communityIdentityRequired ||
    (verifiedCommunityIdentity !== null &&
      run.artifactSha256 !== null &&
      verifiedCommunityIdentity.artifactSha256 === run.artifactSha256 &&
      run.registrySha256 !== null &&
      verifiedCommunityIdentity.registrySha256 === run.registrySha256 &&
      expectedPublisherKeyIds.join('\n') ===
        verifiedPublisherKeyIds.join('\n'));
  const partiallyPinned =
    !legacyUnpinned &&
    (syntheticManifestUnavailable || !communityIdentityVerified);
  if (legacyUnpinned) limitations.add('legacy_unpinned');
  if (partiallyPinned) limitations.add('partially_pinned');
  if (syntheticManifestUnavailable) {
    limitations.add('synthetic_manifest_unavailable');
  }
  const pinning = legacyUnpinned
    ? ('legacy_unpinned' as const)
    : partiallyPinned
      ? ('partially_pinned' as const)
      : ('pinned' as const);
  return {
    actionId: run.actionId,
    attempt: run.attempt,
    connectorId: run.connectorId,
    connectorVersion: run.connectorVersion,
    errorCode: run.errorCode,
    finishedAt: run.finishedAt?.toISOString() ?? null,
    identity: {
      artifactSha256: verifiedCommunityIdentity?.artifactSha256 ?? null,
      manifestSha256: run.manifestSha256,
      pinning,
      protocolVersion: run.protocolVersion,
      publisherKeyIds: [
        ...(verifiedCommunityIdentity?.publisherKeyIds ?? []),
      ].sort(),
      registrySha256: verifiedCommunityIdentity?.registrySha256 ?? null,
    },
    limitations: [...limitations].sort(),
    observedAt: run.observedAt?.toISOString() ?? null,
    outcome: run.resultOutcome,
    runId: run.id,
    startedAt: run.startedAt?.toISOString() ?? null,
    status: run.status,
    usage: run.evidence?.usage ?? null,
    version: 1 as const,
  };
}

const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const MAXIMUM_ADDITIONAL_MASTER_KEYS = 8;
const MAXIMUM_ADDITIONAL_MASTER_KEYS_BYTES = 4_096;

export const cryptoEnvelopeSchema = z.object({
  algorithm: z.literal('A256GCM'),
  ciphertext: z.string().min(1),
  keyId: z.string().min(1),
  nonce: z.string().min(1),
  tag: z.string().min(1),
  version: z.literal(1),
});

export type CryptoEnvelope = z.infer<typeof cryptoEnvelopeSchema>;

export type MasterKey = Readonly<{
  id: string;
  value: Buffer;
}>;

export type MasterKeyRing = Readonly<{
  current: MasterKey;
  keys: ReadonlyMap<string, MasterKey>;
}>;

export function parseMasterKey(id: string, encoded: string): MasterKey {
  if (!id || id !== id.trim() || id.length > 128 || /\p{Cc}/u.test(id)) {
    throw new Error(
      'The master key ID must contain 1 to 128 non-control characters without surrounding whitespace.'
    );
  }

  const value = Buffer.from(encoded, 'base64');
  if (value.length !== KEY_BYTES || value.toString('base64') !== encoded) {
    throw new Error(
      'The master key must be exactly 32 bytes of canonical base64.'
    );
  }

  return { id, value };
}

export function parseMasterKeyRing(
  currentId: string,
  currentEncoded: string,
  additionalEncoded = ''
): MasterKeyRing {
  const current = parseMasterKey(currentId, currentEncoded);
  const keys = new Map<string, MasterKey>([[current.id, current]]);
  if (!additionalEncoded) return { current, keys };
  if (
    Buffer.byteLength(additionalEncoded, 'utf8') >
    MAXIMUM_ADDITIONAL_MASTER_KEYS_BYTES
  ) {
    throw new Error('The additional master-key configuration is too large.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(additionalEncoded);
  } catch {
    throw new Error(
      'The additional master-key configuration must be a JSON object.'
    );
  }
  if (parsed === null || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error(
      'The additional master-key configuration must be a JSON object.'
    );
  }

  const entries = Object.entries(parsed);
  if (entries.length > MAXIMUM_ADDITIONAL_MASTER_KEYS) {
    throw new Error(
      `At most ${MAXIMUM_ADDITIONAL_MASTER_KEYS} additional master keys may be configured.`
    );
  }
  for (const [id, encoded] of entries) {
    if (id === current.id) {
      throw new Error(
        'The current master key must not be repeated in the additional key set.'
      );
    }
    if (typeof encoded !== 'string') {
      throw new Error('Every additional master key must be a base64 string.');
    }
    const key = parseMasterKey(id, encoded);
    if (
      [...keys.values()].some((existing) => existing.value.equals(key.value))
    ) {
      throw new Error(
        'The same master-key material must not be assigned to multiple IDs.'
      );
    }
    keys.set(key.id, key);
  }
  return { current, keys };
}

export function masterKeyRingFromMasterKey(
  masterKey: MasterKey
): MasterKeyRing {
  return {
    current: masterKey,
    keys: new Map([[masterKey.id, masterKey]]),
  };
}

export function masterKeyForEnvelope(
  envelope: CryptoEnvelope,
  masterKeys: MasterKeyRing
): MasterKey {
  const parsedEnvelope = cryptoEnvelopeSchema.parse(envelope);
  const masterKey = masterKeys.keys.get(parsedEnvelope.keyId);
  if (!masterKey) {
    throw new Error('The required master key is not available.');
  }
  return masterKey;
}

export function generateWorkspaceKey(
  workspaceId: string,
  masterKey: MasterKey
): CryptoEnvelope {
  return seal(
    masterKey.value,
    randomBytes(KEY_BYTES),
    workspaceKeyContext(workspaceId),
    masterKey.id
  );
}

export function wrapWorkspaceKey(
  workspaceId: string,
  workspaceKey: Buffer,
  masterKey: MasterKey
): CryptoEnvelope {
  assertWorkspaceKey(workspaceKey);
  return seal(
    masterKey.value,
    workspaceKey,
    workspaceKeyContext(workspaceId),
    masterKey.id
  );
}

export function unwrapWorkspaceKey(
  workspaceId: string,
  wrappedKey: CryptoEnvelope,
  masterKey: MasterKey
): Buffer {
  if (wrappedKey.keyId !== masterKey.id) {
    throw new Error(`Master key ${wrappedKey.keyId} is not available.`);
  }

  const key = open(
    masterKey.value,
    wrappedKey,
    workspaceKeyContext(workspaceId)
  );
  if (key.length !== KEY_BYTES) {
    throw new Error('The unwrapped workspace key has an invalid length.');
  }
  return key;
}

export function unwrapWorkspaceKeyFromRing(
  workspaceId: string,
  wrappedKey: CryptoEnvelope,
  masterKeys: MasterKeyRing
): Buffer {
  return unwrapWorkspaceKey(
    workspaceId,
    wrappedKey,
    masterKeyForEnvelope(wrappedKey, masterKeys)
  );
}

export function rewrapWorkspaceKey(
  workspaceId: string,
  wrappedKey: CryptoEnvelope,
  masterKeys: MasterKeyRing
): CryptoEnvelope {
  const workspaceKey = unwrapWorkspaceKeyFromRing(
    workspaceId,
    wrappedKey,
    masterKeys
  );
  try {
    return wrapWorkspaceKey(workspaceId, workspaceKey, masterKeys.current);
  } finally {
    workspaceKey.fill(0);
  }
}

export function encryptCredential(
  workspaceId: string,
  credentialId: string,
  workspaceKey: Buffer,
  value: Readonly<Record<string, unknown>>
): CryptoEnvelope {
  assertWorkspaceKey(workspaceKey);
  return seal(
    workspaceKey,
    Buffer.from(JSON.stringify(value), 'utf8'),
    credentialContext(workspaceId, credentialId),
    `workspace:${workspaceId}`
  );
}

export function decryptCredential(
  workspaceId: string,
  credentialId: string,
  workspaceKey: Buffer,
  envelope: CryptoEnvelope
): Readonly<Record<string, unknown>> {
  assertWorkspaceKey(workspaceKey);
  const plaintext = open(
    workspaceKey,
    envelope,
    credentialContext(workspaceId, credentialId)
  );
  const parsed: unknown = JSON.parse(plaintext.toString('utf8'));
  if (parsed === null || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error('Decrypted credentials must be a JSON object.');
  }
  return parsed as Readonly<Record<string, unknown>>;
}

export function encryptSourceCursor(
  workspaceId: string,
  sourceRunId: string,
  workspaceKey: Buffer,
  cursor: string
): CryptoEnvelope {
  assertWorkspaceKey(workspaceKey);
  if (!cursor || cursor.length > 1_024 || /\p{Cc}/u.test(cursor)) {
    throw new Error('The source cursor is invalid or too large.');
  }
  return seal(
    workspaceKey,
    Buffer.from(cursor, 'utf8'),
    sourceCursorContext(workspaceId, sourceRunId),
    `workspace:${workspaceId}`
  );
}

export function decryptSourceCursor(
  workspaceId: string,
  sourceRunId: string,
  workspaceKey: Buffer,
  envelope: CryptoEnvelope
): string {
  assertWorkspaceKey(workspaceKey);
  return open(
    workspaceKey,
    envelope,
    sourceCursorContext(workspaceId, sourceRunId)
  ).toString('utf8');
}

function assertWorkspaceKey(key: Buffer): void {
  if (key.length !== KEY_BYTES) {
    throw new Error('A workspace key must be exactly 32 bytes.');
  }
}

function workspaceKeyContext(workspaceId: string): string {
  return `byok-grid:v1:workspace:${workspaceId}:data-key`;
}

function credentialContext(workspaceId: string, credentialId: string): string {
  return `byok-grid:v1:workspace:${workspaceId}:credential:${credentialId}`;
}

function sourceCursorContext(workspaceId: string, sourceRunId: string): string {
  return `byok-grid:v1:workspace:${workspaceId}:source-run:${sourceRunId}:cursor`;
}

function seal(
  key: Buffer,
  plaintext: Buffer,
  context: string,
  keyId: string
): CryptoEnvelope {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(context, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);

  return {
    algorithm: 'A256GCM',
    ciphertext: ciphertext.toString('base64'),
    keyId,
    nonce: nonce.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    version: 1,
  };
}

function open(
  key: Buffer,
  rawEnvelope: CryptoEnvelope,
  context: string
): Buffer {
  const envelope = cryptoEnvelopeSchema.parse(rawEnvelope);
  const nonce = Buffer.from(envelope.nonce, 'base64');
  if (nonce.length !== NONCE_BYTES) {
    throw new Error('The encrypted value has an invalid nonce.');
  }

  const decipher = createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAAD(Buffer.from(context, 'utf8'));
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
    decipher.final(),
  ]);
}
