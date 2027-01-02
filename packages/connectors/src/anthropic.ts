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

const ANTHROPIC_API_HOST = 'api.anthropic.com';
// ponytail: pinned API version from the official SDK; bump when the SDK does.
const ANTHROPIC_VERSION = '2026-10-21';
const DEFAULT_MODEL = 'claude-haiku-5-5';

const anthropicMessageSchema = z.looseObject({
  content: z.array(
    z.looseObject({ text: z.string().optional(), type: z.string() })
  ),
  id: z.string(),
  model: z.string(),
  usage: z
    .looseObject({
      input_tokens: z.number().int().nonnegative(),
      output_tokens: z.number().int().nonnegative(),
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
    'Generate one text enrichment with the Anthropic Messages API and your own API key.',
  hostPolicy: { hosts: [ANTHROPIC_API_HOST], kind: 'fixed' },
  inputFields: llmTextInputFields('Claude', DEFAULT_MODEL),
  inputSchema: llmTextInputSchema(DEFAULT_MODEL),
  name: 'Generate Text',
  outputSchema: llmTextOutputSchema,
  async execute({ context, credential, input }) {
    const payload = await postLlmJson({
      body: {
        max_tokens: input.max_output_tokens,
        messages: [{ content: input.prompt, role: 'user' }],
        model: input.model,
        ...(input.instructions ? { system: input.instructions } : {}),
      },
      fetch: context.fetch,
      headers: {
        'anthropic-version': ANTHROPIC_VERSION,
        'x-api-key': credential.apiKey,
      },
      maxResponseBytes: context.maxResponseBytes,
      provider: 'Anthropic',
      signal: context.abortSignal,
      url: 'https://api.anthropic.com/v1/messages',
    });
    const parsed = anthropicMessageSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ConnectorError(
        'upstream',
        'Anthropic returned an invalid Messages API payload.',
        false,
        { cause: parsed.error }
      );
    }
    const text = parsed.data.content
      .filter((block) => block.type === 'text' && block.text !== undefined)
      .map((block) => block.text)
      .join('\n');
    const usage = parsed.data.usage
      ? {
          inputTokens: parsed.data.usage.input_tokens,
          outputTokens: parsed.data.usage.output_tokens,
          totalTokens:
            parsed.data.usage.input_tokens + parsed.data.usage.output_tokens,
        }
      : null;
    return {
      model: parsed.data.model,
      responseId: parsed.data.id,
      text: requireLlmText('Anthropic', text),
      usage,
    };
  },
};

export const anthropicCredentialSchema = llmApiKeyCredentialSchema;

export const anthropicConnector = defineConnector({
  actions: { generate_text: generateTextAction },
  category: 'ai',
  credentialName: 'Anthropic API key',
  credentialRequired: true,
  credentialSchema: anthropicCredentialSchema,
  description:
    'Generate row-level AI enrichments with Claude through the Messages API using your own Anthropic key.',
  displayName: 'Anthropic',
  documentationUrl: 'https://docs.claude.com/en/api/messages',
  id: 'anthropic',
  protocolVersion: CONNECTOR_PROTOCOL_VERSION,
  version: '1.0.0',
});
