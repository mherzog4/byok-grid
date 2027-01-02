import {
  ConnectorError,
  MAXIMUM_SANDBOX_CONTINUATION_STATE_BYTES,
  MAXIMUM_SANDBOX_INVOCATION_BYTES,
} from '@byok-table/connectors';
import { describe, expect, it, vi } from 'vitest';
import {
  executeSandboxConnector,
  observeSandboxRunnerHealth,
  signSandboxRunnerRequest,
} from './sandbox-runner';

const runner = {
  sharedSecret: 'a deployment secret with at least 32 bytes',
  url: 'http://connector-runner:4319',
};

const execution = {
  actionId: 'lookup',
  artifactSha256: 'a'.repeat(64),
  connectorId: 'community_lookup',
  connectorVersion: '1.0.0',
  credential: { secret: 'workspace-owned' },
  credentialSchema: {
    additionalProperties: false,
    properties: { secret: { minLength: 8, type: 'string' } },
    required: ['secret'],
    type: 'object',
  },
  hostPolicy: { hosts: ['api.example.com'], kind: 'fixed' },
  input: { domain: 'example.com' },
  inputSchema: {
    additionalProperties: false,
    properties: { domain: { type: 'string' } },
    required: ['domain'],
    type: 'object',
  },
  outputSchema: {
    additionalProperties: false,
    properties: { company: { type: 'string' } },
    required: ['company'],
    type: 'object',
  },
  protocolVersion: '1.0',
  publisherKeyIds: ['publisher_a'],
  registrySha256: 'b'.repeat(64),
  runId: '10000000-0000-4000-8000-000000000001',
} as const;

describe('sandbox connector effect loop', () => {
  it('signs the exact timestamp and body envelope', () => {
    expect(signSandboxRunnerRequest(runner.sharedSecret, 123, '{}')).toBe(
      '8d524e1773cbf6e03b66b2a33258d328a59322fbb4ec279f689b7466a9b99b83'
    );
  });

  it('does not report a configured but unreachable runner as healthy', async () => {
    const runnerFetch = vi.fn<typeof fetch>(async () => {
      throw new Error('connection refused');
    });
    await expect(
      observeSandboxRunnerHealth(runner, 'a'.repeat(64), runnerFetch)
    ).resolves.toBe(false);
  });

  it('blocks health when the expected registry digest is missing', async () => {
    const runnerFetch = vi.fn<typeof fetch>();
    await expect(
      observeSandboxRunnerHealth(runner, null, runnerFetch)
    ).resolves.toBe(false);
    expect(runnerFetch).not.toHaveBeenCalled();
  });

  it('requires an exact runner registry identity', async () => {
    const runnerFetch = vi.fn<typeof fetch>(async (_url, init) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('x-byok-grid-signature')).toMatch(/^[0-9a-f]{64}$/);
      return Response.json({
        registrySha256: 'b'.repeat(64),
        status: 'ok',
      });
    });
    await expect(
      observeSandboxRunnerHealth(runner, 'a'.repeat(64), runnerFetch)
    ).resolves.toBe(false);
    await expect(
      observeSandboxRunnerHealth(runner, 'b'.repeat(64), runnerFetch)
    ).resolves.toBe(true);
  });

  it('keeps HTTP on the guarded host path and returns the completed output', async () => {
    const runnerFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          protocolVersion: '1.0',
          step: {
            kind: 'http_request',
            request: {
              bodyBase64: null,
              headers: { accept: 'application/json' },
              method: 'GET',
              url: 'https://api.example.com/v1/lookup',
            },
            state: { page: 1 },
          },
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          protocolVersion: '1.0',
          step: {
            kind: 'complete',
            output: { company: 'Example' },
          },
        })
      );
    const egressFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ company: 'Example' }, { status: 200 })
      );

    await expect(
      executeSandboxConnector(execution, runner, {
        egressFetch,
        runnerFetch,
      })
    ).resolves.toEqual({
      output: { company: 'Example' },
      verifiedIdentity: {
        artifactSha256: 'a'.repeat(64),
        publisherKeyIds: ['publisher_a'],
        registrySha256: 'b'.repeat(64),
      },
    });
    expect(egressFetch).toHaveBeenCalledWith(
      new URL('https://api.example.com/v1/lookup'),
      expect.objectContaining({ method: 'GET', redirect: 'error' })
    );
    const firstRequest = runnerFetch.mock.calls[0]?.[1];
    const firstBody = String(firstRequest?.body);
    const firstHeaders = new Headers(firstRequest?.headers);
    expect(firstHeaders.get('x-byok-grid-signature')).toBe(
      signSandboxRunnerRequest(
        runner.sharedSecret,
        Number(firstHeaders.get('x-byok-grid-timestamp')),
        firstBody
      )
    );
    const firstInvocation = JSON.parse(firstBody);
    expect(firstInvocation).toMatchObject({
      expectedArtifactSha256: 'a'.repeat(64),
      expectedPublisherKeyIds: ['publisher_a'],
      expectedRegistrySha256: 'b'.repeat(64),
    });
    const secondInvocation = JSON.parse(
      String(runnerFetch.mock.calls[1]?.[1]?.body)
    );
    expect(secondInvocation.continuation).toMatchObject({
      response: { status: 200 },
      state: { page: 1 },
    });
  });

  it('treats runner identity mismatch rejection as a terminal policy failure', async () => {
    const runnerFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json(
          { error: { code: 'invalid_execution', message: 'rejected' } },
          { status: 422 }
        )
      );
    const egressFetch = vi.fn<typeof fetch>();
    await expect(
      executeSandboxConnector(execution, runner, { egressFetch, runnerFetch })
    ).rejects.toMatchObject({ code: 'policy', retryable: false });
    expect(egressFetch).not.toHaveBeenCalled();
  });

  it('rejects undeclared hosts before any egress request', async () => {
    const runnerFetch = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        protocolVersion: '1.0',
        step: {
          kind: 'http_request',
          request: {
            bodyBase64: null,
            headers: {},
            method: 'GET',
            url: 'https://metadata.example.net/private',
          },
          state: null,
        },
      })
    );
    const egressFetch = vi.fn<typeof fetch>();
    await expect(
      executeSandboxConnector(execution, runner, {
        egressFetch,
        runnerFetch,
      })
    ).rejects.toMatchObject({
      code: 'policy',
    } satisfies Partial<ConnectorError>);
    expect(egressFetch).not.toHaveBeenCalled();
  });

  it('rejects an oversized write continuation before egress', async () => {
    const runnerFetch = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        protocolVersion: '1.0',
        step: {
          kind: 'http_request',
          request: {
            bodyBase64: Buffer.from('{}').toString('base64'),
            headers: {},
            method: 'POST',
            url: 'https://api.example.com/v1/write',
          },
          state: 'x'.repeat(MAXIMUM_SANDBOX_CONTINUATION_STATE_BYTES - 1),
        },
      })
    );
    const egressFetch = vi.fn<typeof fetch>();

    await expect(
      executeSandboxConnector(execution, runner, {
        egressFetch,
        runnerFetch,
      })
    ).rejects.toMatchObject({ code: 'upstream', retryable: false });
    expect(egressFetch).not.toHaveBeenCalled();
  });

  it('rejects a write continuation whose host envelope exceeds the invocation cap', async () => {
    const emptyInvocation = {
      actionId: execution.actionId,
      connectorId: execution.connectorId,
      connectorVersion: execution.connectorVersion,
      continuation: null,
      credential: execution.credential,
      expectedArtifactSha256: execution.artifactSha256,
      expectedPublisherKeyIds: [...execution.publisherKeyIds].sort(),
      expectedRegistrySha256: execution.registrySha256,
      input: '',
      protocolVersion: execution.protocolVersion,
      runId: execution.runId,
    };
    const initialEnvelopeBytes = Buffer.byteLength(
      JSON.stringify(emptyInvocation)
    );
    const oversizedEnvelopeExecution = {
      ...execution,
      input: 'x'.repeat(
        MAXIMUM_SANDBOX_INVOCATION_BYTES - initialEnvelopeBytes
      ),
      inputSchema: { type: 'string' },
    } as const;
    const runnerFetch = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        protocolVersion: '1.0',
        step: {
          kind: 'http_request',
          request: {
            bodyBase64: Buffer.from('{}').toString('base64'),
            headers: {},
            method: 'POST',
            url: 'https://api.example.com/v1/write',
          },
          state: null,
        },
      })
    );
    const egressFetch = vi.fn<typeof fetch>();

    await expect(
      executeSandboxConnector(oversizedEnvelopeExecution, runner, {
        egressFetch,
        runnerFetch,
      })
    ).rejects.toMatchObject({ code: 'upstream', retryable: false });
    expect(runnerFetch).toHaveBeenCalledOnce();
    expect(egressFetch).not.toHaveBeenCalled();
  });

  it('keeps community GET transport failures retryable', async () => {
    const runnerFetch = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        protocolVersion: '1.0',
        step: {
          kind: 'http_request',
          request: {
            bodyBase64: null,
            headers: {},
            method: 'GET',
            url: 'https://api.example.com/v1/read',
          },
          state: null,
        },
      })
    );
    const egressFetch = vi.fn<typeof fetch>(async () => {
      throw new Error('connection lost');
    });
    await expect(
      executeSandboxConnector(execution, runner, {
        egressFetch,
        runnerFetch,
      })
    ).rejects.toMatchObject({ code: 'transient', retryable: true });
  });

  it('makes ambiguous community writes terminal and unknown', async () => {
    const request = {
      protocolVersion: '1.0',
      step: {
        kind: 'http_request',
        request: {
          bodyBase64: Buffer.from('{}').toString('base64'),
          headers: {},
          method: 'POST',
          url: 'https://api.example.com/v1/write',
        },
        state: null,
      },
    } as const;
    const runnerFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(request));
    const egressFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('connection lost'));
    await expect(
      executeSandboxConnector(execution, runner, {
        egressFetch,
        runnerFetch,
      })
    ).rejects.toMatchObject({ code: 'unknown', retryable: false });
    expect(runnerFetch).toHaveBeenCalledOnce();

    runnerFetch.mockReset().mockResolvedValueOnce(Response.json(request));
    egressFetch.mockResolvedValueOnce(new Response(null, { status: 429 }));
    await expect(
      executeSandboxConnector(execution, runner, {
        egressFetch,
        runnerFetch,
      })
    ).rejects.toMatchObject({ code: 'unknown', retryable: false });
    expect(runnerFetch).toHaveBeenCalledOnce();

    runnerFetch.mockReset().mockResolvedValueOnce(Response.json(request));
    egressFetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(
      executeSandboxConnector(execution, runner, {
        egressFetch,
        runnerFetch,
      })
    ).rejects.toMatchObject({ code: 'unknown', retryable: false });
    expect(runnerFetch).toHaveBeenCalledOnce();

    runnerFetch
      .mockReset()
      .mockResolvedValueOnce(Response.json(request))
      .mockRejectedValueOnce(new Error('runner connection lost'));
    egressFetch.mockResolvedValueOnce(Response.json({ written: true }));
    await expect(
      executeSandboxConnector(execution, runner, {
        egressFetch,
        runnerFetch,
      })
    ).rejects.toMatchObject({ code: 'unknown', retryable: false });
    expect(runnerFetch).toHaveBeenCalledTimes(2);
  });

  it('wraps response stream and runner decode failures after a write as verified unknown outcomes', async () => {
    const request = {
      protocolVersion: '1.0',
      step: {
        kind: 'http_request',
        request: {
          bodyBase64: Buffer.from('{}').toString('base64'),
          headers: {},
          method: 'POST',
          url: 'https://api.example.com/v1/write',
        },
        state: { phase: 'written' },
      },
    } as const;
    const streamFailure = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('response stream failed'));
      },
    });
    const runnerFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(request));
    const egressFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(streamFailure, { status: 200 }));

    await expect(
      executeSandboxConnector(execution, runner, {
        egressFetch,
        runnerFetch,
      })
    ).rejects.toMatchObject({
      code: 'unknown',
      retryable: false,
      verifiedIdentity: {
        artifactSha256: 'a'.repeat(64),
        publisherKeyIds: ['publisher_a'],
        registrySha256: 'b'.repeat(64),
      },
    });

    runnerFetch
      .mockReset()
      .mockResolvedValueOnce(Response.json(request))
      .mockResolvedValueOnce(new Response('{not-json', { status: 200 }));
    egressFetch
      .mockReset()
      .mockResolvedValueOnce(Response.json({ written: true }));

    await expect(
      executeSandboxConnector(execution, runner, {
        egressFetch,
        runnerFetch,
      })
    ).rejects.toMatchObject({
      code: 'unknown',
      retryable: false,
      verifiedIdentity: {
        artifactSha256: 'a'.repeat(64),
        publisherKeyIds: ['publisher_a'],
        registrySha256: 'b'.repeat(64),
      },
    });
  });

  it('makes retryable guest failures terminal after a write across continuations', async () => {
    const runnerFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          protocolVersion: '1.0',
          step: {
            kind: 'http_request',
            request: {
              bodyBase64: Buffer.from('{}').toString('base64'),
              headers: {},
              method: 'POST',
              url: 'https://api.example.com/v1/write',
            },
            state: { phase: 'written' },
          },
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          protocolVersion: '1.0',
          step: {
            kind: 'http_request',
            request: {
              bodyBase64: null,
              headers: {},
              method: 'GET',
              url: 'https://api.example.com/v1/status',
            },
            state: { phase: 'checked' },
          },
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          protocolVersion: '1.0',
          step: {
            code: 'transient',
            kind: 'failure',
            message: 'retry the full run',
            retryable: true,
          },
        })
      );
    const egressFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ written: true }))
      .mockResolvedValueOnce(Response.json({ pending: true }));

    await expect(
      executeSandboxConnector(execution, runner, {
        egressFetch,
        runnerFetch,
      })
    ).rejects.toMatchObject({
      code: 'unknown',
      retryable: false,
      verifiedIdentity: {
        artifactSha256: 'a'.repeat(64),
        publisherKeyIds: ['publisher_a'],
        registrySha256: 'b'.repeat(64),
      },
    });
    expect(runnerFetch).toHaveBeenCalledTimes(3);
    expect(egressFetch).toHaveBeenCalledTimes(2);
  });

  it('sanitizes community failure text and retains verified identity', async () => {
    const sentinels = [
      'workspace-owned',
      'person@example.test',
      'http://127.0.0.1/private',
      'Authorization: Bearer secret-token',
    ];
    const runnerFetch = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        protocolVersion: '1.0',
        step: {
          code: 'upstream',
          kind: 'failure',
          message: sentinels.join(' '),
          retryable: false,
        },
      })
    );
    const error = await executeSandboxConnector(execution, runner, {
      runnerFetch,
    }).catch((failure: unknown) => failure);
    expect(error).toMatchObject({
      code: 'upstream',
      message: 'The community connector provider returned an invalid response.',
      retryable: false,
      verifiedIdentity: {
        artifactSha256: 'a'.repeat(64),
        publisherKeyIds: ['publisher_a'],
        registrySha256: 'b'.repeat(64),
      },
    });
    const serialized = JSON.stringify(error);
    for (const sentinel of sentinels)
      expect(serialized).not.toContain(sentinel);
  });

  it('rejects invalid credentials before RPC and invalid guest output after RPC', async () => {
    const runnerFetch = vi.fn<typeof fetch>();
    await expect(
      executeSandboxConnector(
        { ...execution, credential: { secret: 'short' } },
        runner,
        { runnerFetch }
      )
    ).rejects.toMatchObject({ code: 'authentication' });
    expect(runnerFetch).not.toHaveBeenCalled();

    runnerFetch.mockResolvedValue(
      Response.json({
        protocolVersion: '1.0',
        step: { kind: 'complete', output: { unexpected: true } },
      })
    );
    await expect(
      executeSandboxConnector(execution, runner, { runnerFetch })
    ).rejects.toMatchObject({ code: 'upstream' });
  });
});
