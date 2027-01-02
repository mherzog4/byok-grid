import { executeAction } from '@byok-table/connector-sdk';
import { describe, expect, it, vi } from 'vitest';
import { anthropicConnector } from './anthropic';
import { openRouterConnector } from './openrouter';

function context(host: string, fetch: typeof globalThis.fetch) {
  return {
    abortSignal: new AbortController().signal,
    allowedHosts: new Set([host]),
    fetch,
    idempotencyKey: '11111111-1111-4111-8111-111111111111',
    maxResponseBytes: 16_384,
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
    status,
  });

describe('Anthropic connector', () => {
  it('sends the key as x-api-key and normalizes text and usage', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (request, init) => {
      expect(String(request)).toBe('https://api.anthropic.com/v1/messages');
      const headers = new Headers(init?.headers);
      expect(headers.get('x-api-key')).toBe('sk-ant');
      expect(headers.get('anthropic-version')).toBeTruthy();
      expect(JSON.parse(String(init?.body))).toEqual({
        max_tokens: 1024,
        messages: [{ content: 'Classify Acme.', role: 'user' }],
        model: 'claude-haiku-5-5',
        system: 'One word.',
      });
      return json({
        content: [{ text: 'B2B', type: 'text' }],
        id: 'msg_1',
        model: 'claude-haiku-5-5',
        usage: { input_tokens: 10, output_tokens: 2 },
      });
    });
    const output = await executeAction({
      action: anthropicConnector.actions.generate_text,
      context: context('api.anthropic.com', fetch),
      credential: { apiKey: 'sk-ant' },
      credentialSchema: anthropicConnector.credentialSchema,
      input: { instructions: 'One word.', prompt: 'Classify Acme.' },
    });
    expect(output).toEqual({
      model: 'claude-haiku-5-5',
      responseId: 'msg_1',
      text: 'B2B',
      usage: { inputTokens: 10, outputTokens: 2, totalTokens: 12 },
    });
  });

  it('marks a bad key as a non-retryable authentication error', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => json({}, 401));
    await expect(
      executeAction({
        action: anthropicConnector.actions.generate_text,
        context: context('api.anthropic.com', fetch),
        credential: { apiKey: 'bad' },
        credentialSchema: anthropicConnector.credentialSchema,
        input: { prompt: 'x' },
      })
    ).rejects.toMatchObject({ code: 'authentication', retryable: false });
  });
});

describe('OpenRouter connector', () => {
  it('uses bearer auth, a system message, and normalizes usage', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (request, init) => {
      expect(String(request)).toBe(
        'https://openrouter.ai/api/v1/chat/completions'
      );
      expect(new Headers(init?.headers).get('authorization')).toBe(
        'Bearer sk-or'
      );
      const body = JSON.parse(String(init?.body)) as {
        messages: unknown[];
      };
      expect(body.messages).toEqual([
        { content: 'One word.', role: 'system' },
        { content: 'Classify Acme.', role: 'user' },
      ]);
      return json({
        choices: [{ message: { content: 'B2B', role: 'assistant' } }],
        id: 'gen_1',
        model: 'anthropic/claude-haiku-5-5',
        usage: { completion_tokens: 2, prompt_tokens: 10, total_tokens: 12 },
      });
    });
    const output = await executeAction({
      action: openRouterConnector.actions.generate_text,
      context: context('openrouter.ai', fetch),
      credential: { apiKey: 'sk-or' },
      credentialSchema: openRouterConnector.credentialSchema,
      input: { instructions: 'One word.', prompt: 'Classify Acme.' },
    });
    expect(output).toMatchObject({
      text: 'B2B',
      usage: { inputTokens: 10, outputTokens: 2, totalTokens: 12 },
    });
  });
});
