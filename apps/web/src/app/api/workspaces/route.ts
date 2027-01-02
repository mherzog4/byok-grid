import {
  ensureSqlitePersonalWorkspace,
  listSqliteUserWorkspaces,
} from '@byok-table/db';
import { getApiUser, gridErrorResponse } from '@/lib/grid-api';
import { sqliteDb } from '@/lib/sqlite-database';

/** Lists the caller's workspaces. Headless clients (CLI, MCP) start here. */
export async function GET(request: Request) {
  const user = await getApiUser(request);
  if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    await ensureSqlitePersonalWorkspace(sqliteDb, {
      id: user.id,
      name: user.name,
    });
    return Response.json(await listSqliteUserWorkspaces(sqliteDb, user.id));
  } catch (error) {
    return gridErrorResponse(error, request);
  }
}
