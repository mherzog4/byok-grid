import { recordSqliteWorkerHeartbeat } from '@byok-grid/db';
import { setTimeout as delay } from 'node:timers/promises';
import { workflowWorkerConfig } from './config';
import { workflowDb } from './database';

const HEARTBEAT_INTERVAL_MS = 15_000;

export async function recordWorkerHeartbeats(
  signal: AbortSignal
): Promise<void> {
  const startedAt = new Date();
  const workerId = 'workflow';
  while (!signal.aborted) {
    try {
      const observedAt = new Date();
      await Promise.all([
        recordSqliteWorkerHeartbeat(workflowDb, {
          observedAt,
          startedAt,
          workerId,
        }),
        ...(workflowWorkerConfig.CONNECTOR_RUNNER_URL
          ? [
              recordSqliteWorkerHeartbeat(workflowDb, {
                kind: 'community',
                observedAt,
                startedAt,
                workerId: `${workerId}-community`,
              }),
            ]
          : []),
      ]);
      await delay(HEARTBEAT_INTERVAL_MS, undefined, { signal });
    } catch {
      if (signal.aborted) return;
      await delay(2_000, undefined, { signal }).catch(() => undefined);
    }
  }
}
