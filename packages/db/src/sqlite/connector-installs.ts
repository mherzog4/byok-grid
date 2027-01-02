import { hasWorkspacePermission } from '@byok-table/domain';
import { and, eq } from 'drizzle-orm';
import type { SqliteDatabase } from './client';
import { SqliteGridAccessError } from './grid-errors';
import { workspaceConnectorInstalls, workspaceMembers } from './schema';

async function memberRole(
  db: SqliteDatabase,
  scope: { userId: string; workspaceId: string }
) {
  const [member] = await db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, scope.workspaceId),
        eq(workspaceMembers.userId, scope.userId)
      )
    )
    .limit(1);
  if (!member)
    throw new SqliteGridAccessError('The workspace is not accessible.');
  return member.role;
}

export async function listSqliteConnectorInstalls(
  db: SqliteDatabase,
  scope: { userId: string; workspaceId: string }
): Promise<string[]> {
  await memberRole(db, scope);
  const rows = await db
    .select({ connectorId: workspaceConnectorInstalls.connectorId })
    .from(workspaceConnectorInstalls)
    .where(eq(workspaceConnectorInstalls.workspaceId, scope.workspaceId));
  return rows.map((row) => row.connectorId).sort();
}

/** The caller checks that `connectorId` is a catalog entry of the signed registry. */
export async function setSqliteConnectorInstalled(
  db: SqliteDatabase,
  scope: {
    connectorId: string;
    installed: boolean;
    userId: string;
    workspaceId: string;
  }
): Promise<void> {
  if (!hasWorkspacePermission(await memberRole(db, scope), 'schema.manage')) {
    throw new SqliteGridAccessError(
      'Only a workspace admin can install connectors.'
    );
  }
  if (!scope.installed) {
    await db
      .delete(workspaceConnectorInstalls)
      .where(
        and(
          eq(workspaceConnectorInstalls.workspaceId, scope.workspaceId),
          eq(workspaceConnectorInstalls.connectorId, scope.connectorId)
        )
      );
    return;
  }
  await db
    .insert(workspaceConnectorInstalls)
    .values({
      connectorId: scope.connectorId,
      installedByUserId: scope.userId,
      workspaceId: scope.workspaceId,
    })
    .onConflictDoNothing();
}
