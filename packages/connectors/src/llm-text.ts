import {
  ConnectorError,
  type ConnectorAction,
} from '@byok-table/connector-sdk';
import { z } from 'zod';

/** Shared shape for every text-generation connector (OpenAI, Anthropic, OpenRouter). */
export const llmTextOutputSchema = z.strictObject({
  model: z.string(),
  responseId: z.string(),
  text: z.string(),
  usage: z
    .strictObject({
      inputTokens: z.number().int().nonnegative(),
      outputTokens: z.number().int().nonnegative(),
      totalTokens: z.number().int().nonnegative(),
    })
    .nullable(),
});

export type LlmTextOutput = z.infer<typeof llmTextOutputSchema>;

export const llmApiKeyCredentialSchema = z.strictObject({
  apiKey: z.string().trim().min(1).max(512),
});

export type LlmApiKeyCredential = z.infer<typeof llmApiKeyCredentialSchema>;

export function llmTextInputSchema(defaultModel: string) {
  return z.strictObject({
    instructions: z.string().trim().min(1).max(10_000).optional(),
    max_output_tokens: z.number().int().min(1).max(32_768).default(1_024),
    model: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9~][A-Za-z0-9._:/~-]{0,127}$/)
      .default(defaultModel),
    prompt: z.string().trim().min(1).max(100_000),
  });
}

export type LlmTextInput = z.infer<ReturnType<typeof llmTextInputSchema>>;

export function llmTextInputFields(
  provider: string,
  defaultModel: string
): ConnectorAction<
  LlmTextInput,
  LlmTextOutput,
  LlmApiKeyCredential
>['inputFields'] {
  return [
    {
      description:
        'A text cell containing the row-specific prompt. Use a formula column to combine multiple fields.',
      key: 'prompt',
      label: 'Prompt column',
      required: true,
      source: 'column',
    },
    {
      defaultValue: defaultModel,
      description: `A ${provider} model available to your key.`,
      key: 'model',
      label: 'Model',
      required: true,
      source: 'literal',
      valueType: 'text',
    },
    {
      description:
        'Optional instructions applied consistently to every row in this column.',
      key: 'instructions',
      label: 'Instructions',
      multiline: true,
      required: false,
      source: 'literal',
      valueType: 'text',
    },
    {
      defaultValue: 1_024,
      description: 'Maximum generated tokens for each row.',
      key: 'max_output_tokens',
      label: 'Maximum output tokens',
      required: true,
      source: 'literal',
      valueType: 'number',
    },
  ];
}

export async function postLlmJson(input: {
  body: unknown;
  fetch: typeof globalThis.fetch;
  headers: Record<string, string>;
  maxResponseBytes: number;
  provider: string;
  signal: AbortSignal;
  url: string;
}): Promise<unknown> {
  let response: Response;
  try {
    response = await input.fetch(input.url, {
      body: JSON.stringify(input.body),
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...input.headers,
      },
      method: 'POST',
      redirect: 'manual',
      signal: input.signal,
    });
  } catch (error) {
    if (error instanceof ConnectorError) throw error;
    throw new ConnectorError(
      'transient',
      `${input.provider} could not be reached.`,
      true,
      { cause: error }
    );
  }
  classifyLlmResponse(input.provider, response.status);
  return readBoundedJson(response, input.maxResponseBytes, input.provider);
}

export function classifyLlmResponse(provider: string, status: number): void {
  if (status >= 200 && status < 300) return;
  if (status >= 300 && status < 400) {
    throw new ConnectorError(
      'policy',
      `${provider} redirected the API request.`,
      false
    );
  }
  if (status === 401 || status === 403) {
    throw new ConnectorError(
      'authentication',
      `${provider} rejected the API key.`,
      false
    );
  }
  if (status === 402) {
    throw new ConnectorError(
      'rate_limited',
      `${provider} reports that the account has no credit left.`,
      false
    );
  }
  if (status === 429 || status === 529) {
    throw new ConnectorError(
      'rate_limited',
      `${provider} reached a rate or usage limit.`,
      true
    );
  }
  if (status === 408 || status === 409) {
    throw new ConnectorError(
      'transient',
      `${provider} returned HTTP ${status}.`,
      true
    );
  }
  if (status >= 400 && status < 500) {
    throw new ConnectorError(
      'invalid_input',
      `${provider} rejected the request with HTTP ${status}.`,
      false
    );
  }
  throw new ConnectorError(
    'upstream',
    `${provider} returned HTTP ${status}.`,
    status >= 500
  );
}

async function readBoundedJson(
  response: Response,
  limit: number,
  provider: string
): Promise<unknown> {
  const tooLarge = () =>
    new ConnectorError(
      'response_too_large',
      `${provider}'s response exceeded the ${limit}-byte limit.`,
      false
    );
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > limit) throw tooLarge();
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch (error) {
    throw new ConnectorError(
      'upstream',
      `${provider} returned malformed JSON.`,
      false,
      {
        cause: error,
      }
    );
  }
}

export function requireLlmText(provider: string, text: string): string {
  if (!text) {
    throw new ConnectorError(
      'upstream',
      `${provider} completed without a text output.`,
      false
    );
  }
  return text;
}
