import { getSqliteCellRunEvidence } from '@byok-grid/db';
import { getApiUser } from '@/lib/grid-api';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

vi.mock('@byok-grid/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@byok-grid/db')>();
  return {
    ...actual,
    getSqliteCellRunEvidence: vi.fn(),
  };
});
vi.mock('@/lib/grid-api', () => ({ getApiUser: vi.fn() }));
vi.mock('@/lib/request-correlation', () => ({
  unexpectedApiErrorResponse: vi.fn(() =>
    Response.json({ error: 'Unexpected error.' }, { status: 500 })
  ),
}));
vi.mock('@/lib/sqlite-database', () => ({ sqliteDb: {} }));

const runId = '00000000-0000-4000-8000-000000000083';
const context = {
  params: Promise.resolve({
    columnId: '00000000-0000-4000-8000-000000000084',
    rowId: '00000000-0000-4000-8000-000000000085',
    runId,
    tableId: '00000000-0000-4000-8000-000000000086',
    workspaceId: '00000000-0000-4000-8000-000000000087',
  }),
};

describe('connector run evidence export', () => {
  beforeEach(() => {
    vi.mocked(getApiUser).mockResolvedValue({
      email: 'local-owner@byok-grid.invalid',
      id: 'local-owner',
      name: 'Local owner',
    });
    vi.mocked(getSqliteCellRunEvidence).mockResolvedValue({
      actionId: 'domain_search',
      attempt: 1,
      connectorId: 'hunter',
      connectorVersion: '1.0.0',
      errorCode: null,
      finishedAt: '2026-01-01T00:00:01.000Z',
      identity: {
        artifactSha256: null,
        manifestSha256: 'a'.repeat(64),
        pinning: 'pinned',
        protocolVersion: '1.1',
        publisherKeyIds: [],
        registrySha256: null,
      },
      limitations: ['provider_usage_unavailable'],
      observedAt: '2026-01-01T00:00:01.000Z',
      outcome: 'no_match',
      runId,
      startedAt: '2026-01-01T00:00:00.000Z',
      status: 'succeeded',
      usage: { providerUnits: null },
      version: 1,
    });
  });

  it('returns authenticated downloadable redacted JSON', async () => {
    const response = await GET(
      new Request('http://localhost/evidence'),
      context
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('content-disposition')).toContain(runId);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    await expect(response.json()).resolves.toMatchObject({
      outcome: 'no_match',
      runId,
      version: 1,
    });
  });

  it('rejects an unauthenticated request', async () => {
    vi.mocked(getApiUser).mockResolvedValue(null as never);
    const response = await GET(
      new Request('http://localhost/evidence'),
      context
    );
    expect(response.status).toBe(401);
  });
});
