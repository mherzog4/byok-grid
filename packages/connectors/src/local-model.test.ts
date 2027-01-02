import { executeAction } from '@byok-table/connector-sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createLocalModelConnector,
  createLocalModelEgressFetch,
  readLocalModelBaseUrl,
} from './local-model';

afterEach(() => vi.unstubAllGlobals());

describe('local model connector', () => {
  it('is absent unless the operator configures a clean http(s) URL', () => {
    expect(readLocalModelBaseUrl({})).toBeNull();
    expect(
      readLocalModelBaseUrl({
        BYOK_GRID_LOCAL_MODEL_URL: 'http://127.0.0.1:11434/v1',
      })?.href
    ).toBe('http://127.0.0.1:11434/v1/');
    expect(() =>
      readLocalModelBaseUrl({ BYOK_GRID_LOCAL_MODEL_URL: 'file:///etc/passwd' })
    ).toThrow();
    expect(() =>
      readLocalModelBaseUrl({
        BYOK_GRID_LOCAL_MODEL_URL: 'http://u:p@127.0.0.1/v1',
      })
    ).toThrow();
  });

  it('reaches only the configured origin', async () => {
    const base = new URL('http://127.0.0.1:11434/v1/');
    const upstream = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', upstream);
    const egress = createLocalModelEgressFetch(base);
    await egress('http://127.0.0.1:11434/v1/chat/completions');
    expect(upstream).toHaveBeenCalledOnce();
    await expect(
      egress('http://169.254.169.254/latest/meta-data')
    ).rejects.toMatchObject({ code: 'policy' });
    await expect(egress('http://127.0.0.1:6379/')).rejects.toMatchObject({
      code: 'policy',
    });
    expect(upstream).toHaveBeenCalledOnce();
  });

  it('calls chat/completions with no credential and normalizes usage', async () => {
    const base = new URL('http://127.0.0.1:11434/v1/');
    const connector = createLocalModelConnector(base);
    const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
      expect(String(url)).toBe('http://127.0.0.1:11434/v1/chat/completions');
      expect(new Headers(init?.headers).has('authorization')).toBe(false);
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'B2B' } }],
          model: 'llama3.2',
          usage: { completion_tokens: 1, prompt_tokens: 9 },
        }),
        { status: 200 }
      );
    });
    const output = await executeAction({
      action: connector.actions.generate_text,
      context: {
        abortSignal: new AbortController().signal,
        allowedHosts: new Set(['127.0.0.1']),
        fetch,
        idempotencyKey: '11111111-1111-4111-8111-111111111111',
        maxResponseBytes: 16_384,
      },
      credential: null,
      credentialSchema: connector.credentialSchema,
      input: { prompt: 'Classify Acme.' },
    });
    expect(output).toMatchObject({ text: 'B2B', usage: { totalTokens: 10 } });
  });
});

describe('demo connector', () => {
  it('returns the same fake company for the same domain, with no network', async () => {
    const { demoConnector } = await import('./demo');
    const fetch = vi.fn();
    const run = () =>
      executeAction({
        action: demoConnector.actions.company_lookup,
        context: {
          abortSignal: new AbortController().signal,
          allowedHosts: new Set(['demo.byok-grid.invalid']),
          fetch,
          idempotencyKey: '11111111-1111-4111-8111-111111111111',
          maxResponseBytes: 16_384,
        },
        credential: null,
        credentialSchema: demoConnector.credentialSchema,
        input: { domain: 'https://Acme.com/about' },
      });
    const first = await run();
    expect(first).toEqual(await run());
    expect(first.company).toMatchObject({ domain: 'acme.com', name: 'Acme' });
    expect(fetch).not.toHaveBeenCalled();
  });
});
