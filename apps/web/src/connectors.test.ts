import { describe, expect, it } from 'vitest';
import { GET } from './app/api/connectors/route';

describe('connector catalog API', () => {
  it('returns cacheable serializable manifests without executable code', async () => {
    const response = GET();
    const body = (await response.json()) as {
      connectors: Array<{
        actions: Array<{
          hosts: string[];
          id: string;
          outputType: string;
          resultSemantics: { kind: string };
        }>;
        artifactSha256: string | null;
        id: string;
        manifestSha256: string;
        publisherKeyIds: string[];
        registrySha256: string | null;
        version: string;
      }>;
    };

    expect(response.headers.get('cache-control')).toBe('public, max-age=300');
    expect(body.connectors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          actions: expect.arrayContaining([
            expect.objectContaining({
              hosts: ['api.hunter.io'],
              id: 'domain_search',
              outputType: 'json',
              resultSemantics: expect.objectContaining({ kind: 'collection' }),
            }),
          ]),
          artifactSha256: null,
          id: 'hunter',
          manifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
          publisherKeyIds: [],
          registrySha256: null,
          version: '1.1.0',
        }),
        expect.objectContaining({
          actions: expect.arrayContaining([
            expect.objectContaining({ id: 'generate_text' }),
          ]),
          id: 'openai',
        }),
      ])
    );
    expect(JSON.stringify(body)).not.toContain('execute');
  });
});
