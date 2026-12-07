import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import {
  CONNECTOR_PROTOCOL_VERSION,
  CONNECTOR_SANDBOX_PROTOCOL_VERSION,
  ConnectorError,
  MAXIMUM_SANDBOX_CONTINUATION_STATE_BYTES,
  MAXIMUM_SANDBOX_INVOCATION_BYTES,
  canonicalizeConnectorManifest,
  classifyConnectorResult,
  connectorManifestSchema,
  createConnectorManifest,
  defineConnector,
  executeAction,
  extractConnectorCellValue,
  sandboxConnectorInvocationSchema,
  sandboxConnectorResultSchema,
  sandboxHttpContinuationFitsInvocation,
} from './index';

const credentialSchema = z.strictObject({ apiKey: z.string().min(1) });
const action = {
  cellOutput: { valueType: 'json' as const },
  description: 'Looks up one company.',
  hostPolicy: { hosts: ['api.example.com'], kind: 'fixed' as const },
  inputFields: [
    {
      description: 'Company domain.',
      key: 'domain',
      label: 'Domain',
      required: true,
      source: 'column' as const,
    },
  ],
  inputSchema: z.strictObject({ domain: z.string().min(1) }),
  name: 'Company lookup',
  outputSchema: z.strictObject({ company: z.string() }),
  resultSemantics: {
    itemsPath: ['companies'],
    kind: 'collection' as const,
    totalCountPath: ['total'],
  },
  async execute({ input }: { input: { domain: string } }) {
    return { company: input.domain };
  },
};

const connector = defineConnector({
  actions: { lookup: action },
  category: 'data',
  credentialName: 'API key',
  credentialRequired: true,
  credentialSchema,
  description: 'Example connector.',
  displayName: 'Example',
  documentationUrl: 'https://example.com/docs',
  id: 'example',
  protocolVersion: CONNECTOR_PROTOCOL_VERSION,
  version: '1.0.0',
});

describe('connector protocol', () => {
  it('exports serializable schemas without executable functions', () => {
    const manifest = createConnectorManifest(connector);
    expect(manifest).toMatchObject({
      actions: [{ id: 'lookup', inputSchema: { type: 'object' } }],
      id: 'example',
      protocolVersion: '1.2',
    });
    expect(JSON.stringify(manifest)).not.toContain('execute');
    expect(JSON.parse(JSON.stringify(manifest))).toEqual(manifest);
    expect(hasOnlyPlainJsonObjects(manifest)).toBe(true);
  });

  it('canonicalizes manifests independently of object key order', () => {
    const manifest = createConnectorManifest(connector);
    const reordered = Object.fromEntries(
      Object.entries(manifest).reverse()
    ) as typeof manifest;
    expect(canonicalizeConnectorManifest(reordered)).toBe(
      canonicalizeConnectorManifest(manifest)
    );
  });

  it('classifies declared collection results without changing raw output', () => {
    const output = { companies: [{ id: 'one' }], total: 2 };
    expect(classifyConnectorResult(output, action.resultSemantics)).toBe(
      'partial'
    );
    expect(
      classifyConnectorResult(
        { companies: [], total: 0 },
        action.resultSemantics
      )
    ).toBe('no_match');
    expect(output).toEqual({ companies: [{ id: 'one' }], total: 2 });
  });

  it('defaults protocol 1.1 manifests without rewriting their version', () => {
    const manifest = createConnectorManifest(connector);
    const legacyAction = { ...manifest.actions[0] } as Record<string, unknown>;
    delete legacyAction.resultSemantics;
    const parsed = connectorManifestSchema.parse({
      ...manifest,
      actions: [legacyAction],
      protocolVersion: '1.1',
    });
    expect(parsed).toMatchObject({
      actions: [{ resultSemantics: { kind: 'always_match' } }],
      protocolVersion: '1.1',
    });
    expect(
      connectorManifestSchema.safeParse({
        ...manifest,
        actions: [legacyAction],
      }).success
    ).toBe(false);
  });

  it('classifies invalid credentials without executing provider code', async () => {
    await expect(
      executeAction({
        action,
        context: {
          abortSignal: new AbortController().signal,
          allowedHosts: new Set(['api.example.com']),
          fetch,
          idempotencyKey: 'run-1',
          maxResponseBytes: 1024,
        },
        credential: {},
        credentialSchema,
        input: { domain: 'example.com' },
      })
    ).rejects.toEqual(
      expect.objectContaining<Partial<ConnectorError>>({
        code: 'authentication',
        retryable: false,
      })
    );
  });

  it('rejects invalid fixed host declarations during registration', () => {
    expect(() =>
      defineConnector({
        ...connector,
        actions: {
          lookup: {
            ...action,
            hostPolicy: { hosts: ['https://api.example.com'], kind: 'fixed' },
          },
        },
        id: 'unsafe',
      })
    ).toThrow(/Invalid connector host/);
  });

  it('extracts a typed cell value without discarding full action output', () => {
    const output = {
      meta: { requestId: 'request-1' },
      result: { text: 'Acme' },
    };
    expect(
      extractConnectorCellValue(output, {
        path: ['result', 'text'],
        valueType: 'text',
      })
    ).toEqual({ type: 'text', value: 'Acme' });
    expect(output.meta.requestId).toBe('request-1');
  });

  it('rejects literal field defaults whose declared type is wrong', () => {
    expect(() =>
      defineConnector({
        ...connector,
        actions: {
          lookup: {
            ...action,
            inputFields: [
              {
                defaultValue: 'not-a-number',
                description: 'Limit.',
                key: 'limit',
                label: 'Limit',
                required: true,
                source: 'literal',
                valueType: 'number',
              },
            ],
          },
        },
        id: 'invalid_literal',
      })
    ).toThrow(/does not match number/);
  });

  it('models sandbox networking as a bounded host-executed effect', () => {
    const invocation = sandboxConnectorInvocationSchema.parse({
      actionId: 'lookup',
      connectorId: 'community_example',
      connectorVersion: '1.0.0',
      continuation: null,
      credential: { apiKey: 'secret' },
      expectedArtifactSha256: 'a'.repeat(64),
      expectedPublisherKeyIds: ['publisher_a'],
      expectedRegistrySha256: 'b'.repeat(64),
      input: { domain: 'example.com' },
      protocolVersion: CONNECTOR_SANDBOX_PROTOCOL_VERSION,
      runId: '10000000-0000-4000-8000-000000000001',
    });
    expect(invocation.continuation).toBeNull();
    expect(
      sandboxConnectorResultSchema.parse({
        protocolVersion: CONNECTOR_SANDBOX_PROTOCOL_VERSION,
        step: {
          kind: 'http_request',
          request: {
            bodyBase64: null,
            headers: { authorization: 'Bearer example' },
            method: 'GET',
            url: 'https://api.example.com/company',
          },
          state: { page: 1 },
        },
      })
    ).toMatchObject({ step: { kind: 'http_request' } });
    expect(
      sandboxConnectorResultSchema.safeParse({
        protocolVersion: CONNECTOR_SANDBOX_PROTOCOL_VERSION,
        step: {
          kind: 'http_request',
          request: {
            bodyBase64: null,
            headers: {},
            method: 'GET',
            url: 'http://127.0.0.1/private',
          },
          state: null,
        },
      }).success
    ).toBe(false);
  });

  it('measures continuation state as canonical UTF-8 JSON', () => {
    const result = (state: string) => ({
      protocolVersion: CONNECTOR_SANDBOX_PROTOCOL_VERSION,
      step: {
        kind: 'http_request' as const,
        request: {
          bodyBase64: null,
          headers: {},
          method: 'POST' as const,
          url: 'https://api.example.com/write',
        },
        state,
      },
    });
    const exactAscii = 'x'.repeat(MAXIMUM_SANDBOX_CONTINUATION_STATE_BYTES - 2);
    expect(new TextEncoder().encode(JSON.stringify(exactAscii))).toHaveLength(
      MAXIMUM_SANDBOX_CONTINUATION_STATE_BYTES
    );
    expect(
      sandboxConnectorResultSchema.safeParse(result(exactAscii)).success
    ).toBe(true);

    const oneByteOver = `${exactAscii}x`;
    expect(new TextEncoder().encode(JSON.stringify(oneByteOver))).toHaveLength(
      MAXIMUM_SANDBOX_CONTINUATION_STATE_BYTES + 1
    );
    expect(
      sandboxConnectorResultSchema.safeParse(result(oneByteOver)).success
    ).toBe(false);

    const exactUtf8 = `${'😀'.repeat(
      (MAXIMUM_SANDBOX_CONTINUATION_STATE_BYTES - 4) / 4
    )}aa`;
    expect(new TextEncoder().encode(JSON.stringify(exactUtf8))).toHaveLength(
      MAXIMUM_SANDBOX_CONTINUATION_STATE_BYTES
    );
    expect(
      sandboxConnectorResultSchema.safeParse(result(exactUtf8)).success
    ).toBe(true);

    const escapingExpansion = '"'.repeat(
      MAXIMUM_SANDBOX_CONTINUATION_STATE_BYTES / 2
    );
    expect(new TextEncoder().encode(escapingExpansion).byteLength).toBeLessThan(
      MAXIMUM_SANDBOX_CONTINUATION_STATE_BYTES
    );
    expect(
      sandboxConnectorResultSchema.safeParse(result(escapingExpansion)).success
    ).toBe(false);
  });

  it('measures the required continuation wrapper against the invocation cap', () => {
    const empty = sandboxConnectorInvocationSchema.parse({
      actionId: 'lookup',
      connectorId: 'community_example',
      connectorVersion: '1.0.0',
      continuation: null,
      credential: { apiKey: 'secret' },
      expectedArtifactSha256: 'a'.repeat(64),
      expectedPublisherKeyIds: ['publisher_a'],
      expectedRegistrySha256: 'b'.repeat(64),
      input: '',
      protocolVersion: CONNECTOR_SANDBOX_PROTOCOL_VERSION,
      runId: '10000000-0000-4000-8000-000000000001',
    });
    const minimumNextInvocationBytes = new TextEncoder().encode(
      JSON.stringify({
        ...empty,
        continuation: {
          response: { bodyBase64: '', headers: {}, status: 100 },
          state: null,
        },
      })
    ).byteLength;
    const exact = {
      ...empty,
      input: 'x'.repeat(
        MAXIMUM_SANDBOX_INVOCATION_BYTES - minimumNextInvocationBytes
      ),
    };

    expect(sandboxHttpContinuationFitsInvocation(exact, null)).toBe(true);
    expect(
      sandboxHttpContinuationFitsInvocation(
        { ...exact, input: `${exact.input}x` },
        null
      )
    ).toBe(false);
  });

  it('keeps unknown failures out of the legacy sandbox contract', () => {
    const failure = {
      step: {
        code: 'unknown',
        kind: 'failure',
        message: 'The write outcome is unknown.',
        retryable: false,
      },
    };
    expect(
      sandboxConnectorResultSchema.safeParse({
        ...failure,
        protocolVersion: '1.0',
      }).success
    ).toBe(false);
    expect(
      sandboxConnectorResultSchema.safeParse({
        ...failure,
        protocolVersion: '1.1',
      }).success
    ).toBe(true);
  });
});

function hasOnlyPlainJsonObjects(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return true;
  if (Array.isArray(value)) return value.every(hasOnlyPlainJsonObjects);
  if (Object.getPrototypeOf(value) !== Object.prototype) return false;
  return Object.values(value).every(hasOnlyPlainJsonObjects);
}
