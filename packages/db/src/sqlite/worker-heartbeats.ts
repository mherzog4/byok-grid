import { desc, eq } from 'drizzle-orm';
import type { SqliteDatabase } from './client';
import { workerHeartbeats } from './schema';

export async function recordSqliteWorkerHeartbeat(
  db: SqliteDatabase,
  input: {
    kind?: 'community' | 'workflow';
    observedAt: Date;
    registrySha256?: string | null;
    startedAt: Date;
    workerId: string;
  }
): Promise<void> {
  await db
    .insert(workerHeartbeats)
    .values({ ...input, kind: input.kind ?? 'workflow' })
    .onConflictDoUpdate({
      set: {
        observedAt: input.observedAt,
        registrySha256: input.registrySha256 ?? null,
      },
      target: workerHeartbeats.workerId,
    });
}

export async function latestSqliteWorkerHeartbeat(
  db: SqliteDatabase,
  kind: 'community' | 'workflow' = 'workflow'
): Promise<{ observedAt: Date; registrySha256: string | null } | null> {
  const [heartbeat] = await db
    .select({
      observedAt: workerHeartbeats.observedAt,
      registrySha256: workerHeartbeats.registrySha256,
    })
    .from(workerHeartbeats)
    .where(eq(workerHeartbeats.kind, kind))
    .orderBy(desc(workerHeartbeats.observedAt))
    .limit(1);
  return heartbeat ?? null;
}
