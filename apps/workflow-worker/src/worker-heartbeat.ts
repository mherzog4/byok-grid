import {
  loadSandboxConnectorRegistry,
  observeSandboxRunnerHealth,
} from '@byok-table/connectors';
import { recordSqliteWorkerHeartbeat } from '@byok-table/db';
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
      await recordSqliteWorkerHeartbeat(workflowDb, {
        observedAt,
        startedAt,
        workerId,
      });
      if (
        workflowWorkerConfig.CONNECTOR_RUNNER_URL &&
        workflowWorkerConfig.CONNECTOR_RUNNER_SHARED_SECRET
      ) {
        const expectedRegistrySha256 =
          loadSandboxConnectorRegistry().find(
            ({ registrySha256 }) => registrySha256 !== null
          )?.registrySha256 ?? null;
        if (
          await observeSandboxRunnerHealth(
            {
              sharedSecret: workflowWorkerConfig.CONNECTOR_RUNNER_SHARED_SECRET,
              url: workflowWorkerConfig.CONNECTOR_RUNNER_URL,
            },
            expectedRegistrySha256
          )
        ) {
          await recordSqliteWorkerHeartbeat(workflowDb, {
            kind: 'community',
            observedAt,
            registrySha256: expectedRegistrySha256,
            startedAt,
            workerId: `${workerId}-community`,
          });
        }
      }
      await delay(HEARTBEAT_INTERVAL_MS, undefined, { signal });
    } catch {
      if (signal.aborted) return;
      await delay(2_000, undefined, { signal }).catch(() => undefined);
    }
  }
}
