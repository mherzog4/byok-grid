import { createHmac } from 'node:crypto';
import {
  ConnectorError,
  MAXIMUM_SANDBOX_INVOCATION_BYTES,
  type ConnectorHostPolicy,
  type ConnectorJsonValue,
  type SandboxConnectorInvocation,
  sandboxConnectorResultSchema,
  sandboxHttpContinuationFitsInvocation,
} from '@byok-table/connector-sdk';
import { z } from 'zod';
import { sandboxJsonSchemaMatches } from './sandbox-schema';

const MAXIMUM_UPSTREAM_BYTES = 1_048_576;
const FORBIDDEN_REQUEST_HEADERS = new Set([
  'connection',
  'content-length',
  'host',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

export interface SandboxRunnerClientConfig {
  sharedSecret: string;
  url: string;
}

export interface SandboxConnectorExecution {
  actionId: string;
  artifactSha256: string;
  connectorId: string;
  connectorVersion: string;
  credential: Readonly<Record<string, ConnectorJsonValue>>;
  credentialSchema: Readonly<Record<string, unknown>>;
  hostPolicy: ConnectorHostPolicy;
  input: ConnectorJsonValue;
  inputSchema: Readonly<Record<string, unknown>>;
  outputSchema: Readonly<Record<string, unknown>>;
  protocolVersion: SandboxConnectorInvocation['protocolVersion'];
  publisherKeyIds: readonly string[];
  registrySha256: string | null;
  runId: string;
}

export type VerifiedSandboxConnectorIdentity = Readonly<{
  artifactSha256: string;
  publisherKeyIds: readonly string[];
  registrySha256: string | null;
}>;

export interface VerifiedSandboxConnectorExecution {
  output: ConnectorJsonValue;
  verifiedIdentity: VerifiedSandboxConnectorIdentity;
}

export class VerifiedSandboxConnectorError extends ConnectorError {
  constructor(
    error: ConnectorError,
    public readonly verifiedIdentity: VerifiedSandboxConnectorIdentity
  ) {
    super(error.code, error.message, error.retryable, { cause: error });
    this.name = 'VerifiedSandboxConnectorError';
  }
}

export function sandboxEffectBudget(_execution: SandboxConnectorExecution) {
  return 4;
}

export async function executeSandboxConnector(
  execution: SandboxConnectorExecution,
  runner: SandboxRunnerClientConfig,
  dependencies: {
    egressFetch?: typeof globalThis.fetch;
    runnerFetch?: typeof globalThis.fetch;
  } = {}
): Promise<VerifiedSandboxConnectorExecution> {
  if (execution.hostPolicy.kind !== 'fixed') {
    throw new ConnectorError(
      'policy',
      'Sandbox connectors must declare fixed egress hosts.',
      false
    );
  }
  if (
    !sandboxJsonSchemaMatches(execution.credentialSchema, execution.credential)
  ) {
    throw new ConnectorError(
      'authentication',
      'The stored sandbox connector credential is invalid.',
      false
    );
  }
  if (!sandboxJsonSchemaMatches(execution.inputSchema, execution.input)) {
    throw new ConnectorError(
      'invalid_input',
      'The sandbox connector input does not match its installed schema.',
      false
    );
  }

  const allowedHosts = new Set(
    execution.hostPolicy.hosts.map((host) => host.toLowerCase())
  );
  const egressFetch = dependencies.egressFetch ?? globalThis.fetch;
  let continuation: SandboxConnectorInvocation['continuation'] = null;
  const effectBudget = sandboxEffectBudget(execution);
  const verifiedIdentity: VerifiedSandboxConnectorIdentity = {
    artifactSha256: execution.artifactSha256,
    publisherKeyIds: [...execution.publisherKeyIds].sort(),
    registrySha256: execution.registrySha256,
  };
  let identityVerified = false;
  let writeEffectAttempted = false;

  try {
    for (let stepNumber = 0; stepNumber <= effectBudget; stepNumber += 1) {
      const invocation = {
        actionId: execution.actionId,
        connectorId: execution.connectorId,
        connectorVersion: execution.connectorVersion,
        continuation,
        credential: execution.credential,
        expectedArtifactSha256: execution.artifactSha256,
        expectedPublisherKeyIds: [...execution.publisherKeyIds].sort(),
        expectedRegistrySha256: execution.registrySha256,
        input: execution.input,
        protocolVersion: execution.protocolVersion,
        runId: execution.runId,
      } satisfies SandboxConnectorInvocation;
      let result;
      try {
        result = await invokeRunner(
          invocation,
          runner,
          dependencies.runnerFetch ?? globalThis.fetch
        );
      } catch (error) {
        if (!writeEffectAttempted) throw error;
        throw new ConnectorError(
          'unknown',
          'The community connector write outcome is unknown after the runner failed.',
          false,
          { cause: error }
        );
      }
      identityVerified = true;

      if (result.step.kind === 'complete') {
        if (
          !sandboxJsonSchemaMatches(execution.outputSchema, result.step.output)
        ) {
          throw new ConnectorError(
            'upstream',
            'The sandbox connector output does not match its installed schema.',
            false
          );
        }
        return {
          output: result.step.output,
          verifiedIdentity,
        };
      }
      if (result.step.kind === 'failure') {
        if (writeEffectAttempted && result.step.retryable) {
          throw new ConnectorError(
            'unknown',
            'The community connector write outcome is unknown after the connector reported a retryable failure.',
            false
          );
        }
        throw communityConnectorFailure(
          result.step.code,
          result.step.retryable
        );
      }
      if (stepNumber === effectBudget) {
        throw new ConnectorError(
          'policy',
          'The sandbox connector exceeded its HTTP effect budget.',
          false
        );
      }
      if (
        !sandboxHttpContinuationFitsInvocation(invocation, result.step.state)
      ) {
        throw new ConnectorError(
          'upstream',
          'The sandbox connector continuation cannot fit in the next invocation.',
          false
        );
      }

      const requestUrl = validateEffectUrl(
        result.step.request.url,
        allowedHosts
      );
      const headers = sanitizeRequestHeaders(result.step.request.headers);
      const body = decodeBase64Body(result.step.request.bodyBase64);
      const write = result.step.request.method !== 'GET';
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30_000);
      try {
        if (write) writeEffectAttempted = true;
        let response: Response;
        try {
          response = await egressFetch(requestUrl, {
            body,
            headers,
            method: result.step.request.method,
            redirect: 'error',
            signal: controller.signal,
          });
        } catch (error) {
          if (
            error instanceof ConnectorError &&
            (!write || error.code === 'policy')
          ) {
            throw error;
          }
          throw new ConnectorError(
            write ? 'unknown' : 'transient',
            write
              ? 'The community connector write outcome is unknown because the upstream connection failed.'
              : 'The community connector upstream request could not be completed.',
            !write,
            { cause: error }
          );
        }
        if (write && (response.status === 429 || response.status >= 500)) {
          throw new ConnectorError(
            'unknown',
            `The community connector write outcome is unknown after HTTP ${response.status}.`,
            false
          );
        }
        let responseBytes: Uint8Array;
        try {
          responseBytes = await readBodyWithinLimit(
            response,
            MAXIMUM_UPSTREAM_BYTES
          );
        } catch (error) {
          if (!write) throw error;
          throw new ConnectorError(
            'unknown',
            'The community connector write outcome is unknown because the upstream response could not be read.',
            false,
            { cause: error }
          );
        }
        continuation = {
          response: {
            bodyBase64: Buffer.from(responseBytes).toString('base64'),
            headers: sanitizeResponseHeaders(response.headers),
            status: response.status,
          },
          state: result.step.state,
        };
      } finally {
        clearTimeout(timeout);
      }
    }
    throw new ConnectorError(
      'policy',
      'The sandbox connector did not finish.',
      false
    );
  } catch (error) {
    if (
      identityVerified &&
      error instanceof ConnectorError &&
      !(error instanceof VerifiedSandboxConnectorError)
    ) {
      throw new VerifiedSandboxConnectorError(error, verifiedIdentity);
    }
    throw error;
  }
}

export async function observeSandboxRunnerHealth(
  runner: SandboxRunnerClientConfig,
  expectedRegistrySha256: string | null,
  runnerFetch: typeof globalThis.fetch = globalThis.fetch
): Promise<boolean> {
  if (expectedRegistrySha256 === null) return false;
  const timestamp = Math.floor(Date.now() / 1_000);
  try {
    const response = await runnerFetch(new URL('/v1/health', runner.url), {
      headers: {
        'x-byok-table-signature': signSandboxRunnerRequest(
          runner.sharedSecret,
          timestamp,
          ''
        ),
        'x-byok-table-timestamp': String(timestamp),
        'x-byok-grid-signature': signSandboxRunnerRequest(
          runner.sharedSecret,
          timestamp,
          ''
        ),
        'x-byok-grid-timestamp': String(timestamp),
      },
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(2_000),
    });
    if (!response.ok) return false;
    const bytes = await readBodyWithinLimit(response, 4_096);
    const parsed = z
      .strictObject({
        registrySha256: z.string().regex(/^[0-9a-f]{64}$/),
        status: z.literal('ok'),
      })
      .safeParse(JSON.parse(Buffer.from(bytes).toString('utf8')) as unknown);
    return (
      parsed.success && parsed.data.registrySha256 === expectedRegistrySha256
    );
  } catch {
    return false;
  }
}

export function signSandboxRunnerRequest(
  secret: string,
  timestamp: number,
  body: string
): string {
  return createHmac('sha256', secret)
    .update(`v1:${timestamp}:`)
    .update(body)
    .digest('hex');
}

async function invokeRunner(
  invocation: SandboxConnectorInvocation,
  runner: SandboxRunnerClientConfig,
  runnerFetch: typeof globalThis.fetch
) {
  const body = JSON.stringify(invocation);
  if (Buffer.byteLength(body) > MAXIMUM_SANDBOX_INVOCATION_BYTES) {
    throw new ConnectorError(
      'invalid_input',
      'The sandbox connector invocation is too large.',
      false
    );
  }
  const timestamp = Math.floor(Date.now() / 1_000);
  let response: Response;
  try {
    response = await runnerFetch(new URL('/v1/execute', runner.url), {
      body,
      headers: {
        'content-type': 'application/json',
        'x-byok-table-signature': signSandboxRunnerRequest(
          runner.sharedSecret,
          timestamp,
          body
        ),
        'x-byok-table-timestamp': String(timestamp),
        'x-byok-grid-signature': signSandboxRunnerRequest(
          runner.sharedSecret,
          timestamp,
          body
        ),
        'x-byok-grid-timestamp': String(timestamp),
      },
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new ConnectorError(
      'transient',
      'The sandbox connector runner is unavailable.',
      true,
      { cause: error }
    );
  }
  if (!response.ok) {
    throw new ConnectorError(
      response.status >= 500 ? 'transient' : 'policy',
      'The sandbox connector runner rejected the invocation.',
      response.status >= 500
    );
  }
  const bytes = await readBodyWithinLimit(
    response,
    MAXIMUM_SANDBOX_INVOCATION_BYTES
  );
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(bytes).toString('utf8'));
  } catch (error) {
    throw new ConnectorError(
      'upstream',
      'The sandbox connector returned invalid JSON.',
      false,
      { cause: error }
    );
  }
  const parsed = sandboxConnectorResultSchema.safeParse(value);
  if (
    !parsed.success ||
    parsed.data.protocolVersion !== invocation.protocolVersion
  ) {
    throw new ConnectorError(
      'upstream',
      'The sandbox connector returned an invalid protocol result.',
      false,
      { cause: parsed.success ? undefined : parsed.error }
    );
  }
  return parsed.data;
}

function communityConnectorFailure(
  code:
    | 'authentication'
    | 'invalid_input'
    | 'policy'
    | 'rate_limited'
    | 'response_too_large'
    | 'transient'
    | 'unknown'
    | 'upstream',
  retryable: boolean
): ConnectorError {
  const messages = {
    authentication: 'The community connector rejected its credential.',
    invalid_input: 'The community connector rejected its input.',
    policy: 'The community connector violated an execution policy.',
    rate_limited: 'The community connector provider rate limit was exceeded.',
    response_too_large: 'The community connector response was too large.',
    transient: 'The community connector reported a temporary failure.',
    unknown: 'The community connector write outcome is unknown.',
    upstream: 'The community connector provider returned an invalid response.',
  } as const;
  return new ConnectorError(
    code,
    messages[code],
    code === 'unknown' ? false : retryable
  );
}

function validateEffectUrl(
  urlValue: string,
  allowedHosts: ReadonlySet<string>
) {
  const url = new URL(urlValue);
  if (
    url.protocol !== 'https:' ||
    Boolean(url.username || url.password) ||
    (url.port !== '' && url.port !== '443') ||
    !allowedHosts.has(url.hostname.toLowerCase())
  ) {
    throw new ConnectorError(
      'policy',
      'The sandbox connector requested a URL outside its fixed host policy.',
      false
    );
  }
  return url;
}

function sanitizeRequestHeaders(input: Record<string, string>): Headers {
  const headers = new Headers();
  let totalBytes = 0;
  for (const [name, value] of Object.entries(input)) {
    const normalized = name.toLowerCase();
    totalBytes += Buffer.byteLength(name) + Buffer.byteLength(value);
    if (
      FORBIDDEN_REQUEST_HEADERS.has(normalized) ||
      normalized.startsWith('proxy-') ||
      totalBytes > 32_768
    ) {
      throw new ConnectorError(
        'policy',
        'The sandbox connector requested forbidden HTTP headers.',
        false
      );
    }
    headers.set(name, value);
  }
  return headers;
}

function sanitizeResponseHeaders(input: Headers): Record<string, string> {
  const output: Record<string, string> = {};
  let totalBytes = 0;
  for (const [name, value] of input) {
    if (name.toLowerCase() === 'set-cookie') continue;
    totalBytes += Buffer.byteLength(name) + Buffer.byteLength(value);
    if (totalBytes > 32_768) break;
    output[name] = value.slice(0, 8_192);
  }
  return output;
}

function decodeBase64Body(
  value: string | null
): Uint8Array<ArrayBuffer> | null {
  if (value === null) return null;
  if (
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value
    )
  ) {
    throw new ConnectorError(
      'invalid_input',
      'The sandbox connector returned an invalid request body.',
      false
    );
  }
  const body = Buffer.from(value, 'base64');
  if (body.byteLength > MAXIMUM_UPSTREAM_BYTES) {
    throw new ConnectorError(
      'response_too_large',
      'The sandbox connector request body is too large.',
      false
    );
  }
  return body;
}

async function readBodyWithinLimit(
  response: Response,
  maximumBytes: number
): Promise<Uint8Array> {
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    throw new ConnectorError(
      'response_too_large',
      'The connector response is too large.',
      false
    );
  }
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maximumBytes) {
        await reader.cancel();
        throw new ConnectorError(
          'response_too_large',
          'The connector response is too large.',
          false
        );
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ConnectorError) throw error;
    throw new ConnectorError(
      'upstream',
      'The connector response body could not be read.',
      false,
      { cause: error }
    );
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}
