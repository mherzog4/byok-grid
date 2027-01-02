import {
  CONNECTOR_PROTOCOL_VERSION,
  ConnectorError,
  defineConnector,
  type ConnectorAction,
} from '@byok-table/connector-sdk';
import { z } from 'zod';
import {
  llmApiKeyCredentialSchema,
  llmTextInputFields,
  llmTextInputSchema,
  llmTextOutputSchema,
  postLlmJson,
  requireLlmText,
  type LlmApiKeyCredential,
  type LlmTextInput,
  type LlmTextOutput,
} from './llm-text';

const OPENROUTER_API_HOST = 'openrouter.ai';
const DEFAULT_MODEL = 'anthropic/claude-haiku-5-5';

const chatCompletionSchema = z.looseObject({
  choices: z
    .array(
      z.looseObject({
        message: z.looseObject({ content: z.string().nullable().optional() }),
      })
    )
    .min(1),
  id: z.string(),
  model: z.string(),
  usage: z
    .looseObject({
      completion_tokens: z.number().int().nonnegative(),
      prompt_tokens: z.number().int().nonnegative(),
      total_tokens: z.number().int().nonnegative(),
    })
    .nullable()
    .optional(),
});

const generateTextAction: ConnectorAction<
  LlmTextInput,
  LlmTextOutput,
  LlmApiKeyCredential
> = {
  cellOutput: { path: ['text'], valueType: 'text' },
  description:
    'Generate one text enrichment with any OpenRouter model and your own OpenRouter key.',
  hostPolicy: { hosts: [OPENROUTER_API_HOST], kind: 'fixed' },
  inputFields: llmTextInputFields('OpenRouter', DEFAULT_MODEL),
  inputSchema: llmTextInputSchema(DEFAULT_MODEL),
  name: 'Generate Text',
  outputSchema: llmTextOutputSchema,
  async execute({ context, credential, input }) {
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
      },
      fetch: context.fetch,
      headers: {
        authorization: `Bearer ${credential.apiKey}`,
        'x-title': 'byok-grid',
      },
      maxResponseBytes: context.maxResponseBytes,
      provider: 'OpenRouter',
      signal: context.abortSignal,
      url: 'https://openrouter.ai/api/v1/chat/completions',
    });
    const parsed = chatCompletionSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ConnectorError(
        'upstream',
        'OpenRouter returned an invalid chat completion payload.',
        false,
        { cause: parsed.error }
      );
    }
    const usage = parsed.data.usage
      ? {
          inputTokens: parsed.data.usage.prompt_tokens,
          outputTokens: parsed.data.usage.completion_tokens,
          totalTokens: parsed.data.usage.total_tokens,
        }
      : null;
    return {
      model: parsed.data.model,
      responseId: parsed.data.id,
      text: requireLlmText(
        'OpenRouter',
        parsed.data.choices[0]?.message.content ?? ''
      ),
      usage,
    };
  },
};

export const openRouterCredentialSchema = llmApiKeyCredentialSchema;

export const openRouterConnector = defineConnector({
  actions: { generate_text: generateTextAction },
  category: 'ai',
  credentialName: 'OpenRouter API key',
  credentialRequired: true,
  credentialSchema: openRouterCredentialSchema,
  description:
    'Generate row-level AI enrichments with hundreds of models through OpenRouter using your own key.',
  displayName: 'OpenRouter',
  documentationUrl: 'https://openrouter.ai/docs/api/reference/overview',
  id: 'openrouter',
  protocolVersion: CONNECTOR_PROTOCOL_VERSION,
  version: '1.0.0',
});
