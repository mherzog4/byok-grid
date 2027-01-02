import {
  CONNECTOR_PROTOCOL_VERSION,
  ConnectorError,
  defineConnector,
  type ConnectorAction,
} from '@byok-table/connector-sdk';
import { readBrandedEnvironmentValue } from '@byok-table/domain';
import { z } from 'zod';
import {
  llmTextInputFields,
  llmTextInputSchema,
  llmTextOutputSchema,
  postLlmJson,
  requireLlmText,
  type LlmTextInput,
  type LlmTextOutput,
} from './llm-text';

/**
 * Opt-in local model (Ollama, LM Studio, vLLM, llama.cpp — any
 * OpenAI-compatible `/chat/completions`). The operator sets
 * BYOK_TABLE_LOCAL_MODEL_URL, for example `http://127.0.0.1:11434/v1`.
 * The legacy BYOK_GRID_LOCAL_MODEL_URL name is still accepted.
 *
 * This is the only built-in connector that may reach a private or loopback
 * address, and only the exact configured origin. Without the variable the
 * connector does not exist.
 */
export function readLocalModelBaseUrl(
  environment: Record<string, string | undefined> = process.env
): URL | null {
  const raw = readBrandedEnvironmentValue(
    environment,
    'LOCAL_MODEL_URL'
  )?.trim();
  if (!raw) return null;
  const url = new URL(raw);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'BYOK_TABLE_LOCAL_MODEL_URL must be an http(s) URL without credentials, query, or fragment.'
    );
  }
  if (!url.pathname.endsWith('/')) url.pathname = `${url.pathname}/`;
  return url;
}

const DEFAULT_MODEL = 'llama3.2';

const chatCompletionSchema = z.looseObject({
  choices: z
    .array(
      z.looseObject({
        message: z.looseObject({ content: z.string().nullable().optional() }),
      })
    )
    .min(1),
  id: z.string().optional(),
  model: z.string().optional(),
  usage: z
    .looseObject({
      completion_tokens: z.number().int().nonnegative(),
      prompt_tokens: z.number().int().nonnegative(),
      total_tokens: z.number().int().nonnegative().optional(),
    })
    .nullable()
    .optional(),
});

export function createLocalModelConnector(baseUrl: URL) {
  const generateTextAction: ConnectorAction<LlmTextInput, LlmTextOutput, null> =
    {
      cellOutput: { path: ['text'], valueType: 'text' },
      description:
        'Generate one text enrichment with a model on your own machine or network. No data leaves the configured host.',
      hostPolicy: { hosts: [baseUrl.hostname.toLowerCase()], kind: 'fixed' },
      inputFields: llmTextInputFields('local', DEFAULT_MODEL),
      inputSchema: llmTextInputSchema(DEFAULT_MODEL),
      name: 'Generate Text',
      outputSchema: llmTextOutputSchema,
      async execute({ context, input }) {
        const payload = await postLlmJson({
          body: {
            max_tokens: input.max_output_tokens,
            messages: [
              ...(input.instructions
                ? [{ content: input.instructions, role: 'system' }]
                : []),
              { content: input.prompt, role: 'user' },
            ],
            model: input.model,
            stream: false,
          },
          fetch: context.fetch,
          headers: {},
          maxResponseBytes: context.maxResponseBytes,
          provider: 'The local model',
          signal: context.abortSignal,
          url: new URL('chat/completions', baseUrl).toString(),
        });
        const parsed = chatCompletionSchema.safeParse(payload);
        if (!parsed.success) {
          throw new ConnectorError(
            'upstream',
            'The local model returned an invalid chat completion.',
            false,
            {
              cause: parsed.error,
            }
          );
        }
        const usage = parsed.data.usage
          ? {
              inputTokens: parsed.data.usage.prompt_tokens,
              outputTokens: parsed.data.usage.completion_tokens,
              totalTokens:
                parsed.data.usage.total_tokens ??
                parsed.data.usage.prompt_tokens +
                  parsed.data.usage.completion_tokens,
            }
          : null;
        return {
          model: parsed.data.model ?? input.model,
          responseId: parsed.data.id ?? context.idempotencyKey,
          text: requireLlmText(
            'The local model',
            parsed.data.choices[0]?.message.content ?? ''
          ),
          usage,
        };
      },
    };

  return defineConnector({
    actions: { generate_text: generateTextAction },
    category: 'ai',
    credentialName: 'No credential',
    credentialRequired: false,
    credentialSchema: z.null(),
    description: `Generate row-level AI enrichments with a local OpenAI-compatible model at ${baseUrl.origin}. Zero marginal cost; rows stay on your network.`,
    displayName: 'Local model',
    documentationUrl:
      'https://github.com/ollama/ollama/blob/main/docs/openai.md',
    id: 'local_model',
    protocolVersion: CONNECTOR_PROTOCOL_VERSION,
    version: '1.0.0',
  });
}

/**
 * Fetch for the local model only: allows exactly the configured origin and
 * refuses every other destination, including redirects.
 */
export function createLocalModelEgressFetch(
  baseUrl: URL
): typeof globalThis.fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== baseUrl.origin) {
      throw new ConnectorError(
        'policy',
        'The local model connector can only reach its configured origin.',
        false
      );
    }
    return globalThis.fetch(url, { ...init, redirect: 'manual' });
  };
}
