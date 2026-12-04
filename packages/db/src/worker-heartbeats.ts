import { desc, eq } from 'drizzle-orm';
import type { Database } from './client';
import { workerHeartbeats } from './schema';

export async function recordWorkerHeartbeat(
  db: Database,
  input: { observedAt: Date; startedAt: Date; workerId: string }
): Promise<void> {
  await db
    .insert(workerHeartbeats)
    .values({ ...input, kind: 'worker' })
    .onConflictDoUpdate({
      set: { observedAt: input.observedAt },
      target: workerHeartbeats.workerId,
    });
}

export async function latestWorkerHeartbeat(
  db: Database
): Promise<Date | null> {
  const [heartbeat] = await db
    .select({ observedAt: workerHeartbeats.observedAt })
    .from(workerHeartbeats)
    .where(eq(workerHeartbeats.kind, 'worker'))
    .orderBy(desc(workerHeartbeats.observedAt))
    .limit(1);
  return heartbeat?.observedAt ?? null;
}
