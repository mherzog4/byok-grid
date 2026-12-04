import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openSqliteDatabase, type SqliteDatabaseHandle } from './client';
import { migrateSqliteDatabase } from './migrate';
import {
  latestSqliteWorkerHeartbeat,
  recordSqliteWorkerHeartbeat,
} from './worker-heartbeats';

describe('SQLite worker heartbeat', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;

  beforeEach(async () => {
    databasePath = join(tmpdir(), `byok-grid-heartbeat-${randomUUID()}.sqlite`);
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    await migrateSqliteDatabase(handle.db);
  });

  afterEach(() => {
    handle.close();
    rmSync(databasePath, { force: true });
  });

  it('keeps only the latest durable observation for a worker identity', async () => {
    const startedAt = new Date('2026-01-01T00:00:00.000Z');
    await recordSqliteWorkerHeartbeat(handle.db, {
      observedAt: startedAt,
      startedAt,
      workerId: 'worker-a',
    });
    const latest = new Date('2026-01-01T00:00:15.000Z');
    await recordSqliteWorkerHeartbeat(handle.db, {
      observedAt: latest,
      startedAt,
      workerId: 'worker-a',
    });

    await recordSqliteWorkerHeartbeat(handle.db, {
      kind: 'community',
      observedAt: startedAt,
      registrySha256: 'a'.repeat(64),
      startedAt,
      workerId: 'worker-a-community',
    });
    await recordSqliteWorkerHeartbeat(handle.db, {
      kind: 'community',
      observedAt: latest,
      registrySha256: 'b'.repeat(64),
      startedAt,
      workerId: 'worker-a-community',
    });

    await expect(latestSqliteWorkerHeartbeat(handle.db)).resolves.toEqual({
      observedAt: latest,
      registrySha256: null,
    });
    await expect(
      latestSqliteWorkerHeartbeat(handle.db, 'community')
    ).resolves.toEqual({
      observedAt: latest,
      registrySha256: 'b'.repeat(64),
    });
  });
});
