import { recordWorkerHeartbeat } from '@byok-table/db/postgres';
import { setTimeout as delay } from 'node:timers/promises';
import { db } from './database';

export async function recordWorkerHeartbeats(
  signal: AbortSignal
): Promise<void> {
  const startedAt = new Date();
  const workerId = 'worker';
  while (!signal.aborted) {
    try {
      await recordWorkerHeartbeat(db, {
        observedAt: new Date(),
        startedAt,
        workerId,
      });
      await delay(15_000, undefined, { signal });
    } catch {
      if (signal.aborted) return;
      await delay(2_000, undefined, { signal }).catch(() => undefined);
    }
  }
}
