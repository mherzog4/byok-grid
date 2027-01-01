import { describe, expect, it } from 'vitest';
import { listOpenApiLookupOperations } from './openapi-import';

describe('OpenAPI import', () => {
  it('lists GET lookups with a query parameter and skips the rest', () => {
    const operations = listOpenApiLookupOperations({
      components: {
        parameters: { Domain: { in: 'query', name: 'domain', required: true } },
      },
      openapi: '3.1.0',
      paths: {
        '/companies/find': {
          get: {
            parameters: [{ $ref: '#/components/parameters/Domain' }],
            summary: 'Find company',
          },
        },
        '/companies/{id}': {
          get: { parameters: [{ in: 'query', name: 'x' }] },
        },
        '/people': {
          get: {
            parameters: [
              { in: 'query', name: 'limit' },
              { in: 'query', name: 'email', required: true },
            ],
          },
        },
        '/write': { post: { parameters: [{ in: 'query', name: 'q' }] } },
      },
      servers: [{ url: 'https://api.example.test/v1/' }],
    });
    expect(operations).toEqual([
      {
        baseUrl: 'https://api.example.test/v1/companies/find',
        label: 'GET /companies/find · Find company',
        queryParameter: 'domain',
      },
      {
        baseUrl: 'https://api.example.test/v1/people',
        label: 'GET /people · /people',
        queryParameter: 'email',
      },
    ]);
  });

  it('rejects specs without an https server', () => {
    expect(
      listOpenApiLookupOperations({
        paths: { '/a': { get: {} } },
        servers: [{ url: 'http://x' }],
      })
    ).toEqual([]);
  });

  it('strips trailing server slashes without scanning slash runs twice', () => {
    const operations = listOpenApiLookupOperations({
      paths: {
        '/lookup': {
          get: { parameters: [{ in: 'query', name: 'q' }] },
        },
      },
      servers: [{ url: `https://api.example.test/v1${'/'.repeat(10_000)}` }],
    });
    expect(operations).toEqual([
      {
        baseUrl: 'https://api.example.test/v1/lookup',
        label: 'GET /lookup · /lookup',
        queryParameter: 'q',
      },
    ]);
  });
});
