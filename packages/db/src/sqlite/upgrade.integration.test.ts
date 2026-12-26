import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { openSqliteDatabase, type SqliteDatabaseHandle } from './client';
import { migrateSqliteDatabase } from './migrate';

const currentMigrationsFolder = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../sqlite-migrations'
);

describe('SQLite N-1 upgrade compatibility', () => {
  let directory: string | undefined;
  let handle: SqliteDatabaseHandle | undefined;

  afterEach(() => {
    handle?.close();
    if (directory) rmSync(directory, { force: true, recursive: true });
  });

  it('preserves populated data and remains readable by the previous migration set', async () => {
    directory = mkdtempSync(join(tmpdir(), 'byok-grid-upgrade-'));
    const previousMigrationsFolder = createPreviousMigrationsFolder(directory);
    handle = await openSqliteDatabase({
      url: `file:${join(directory, 'upgrade.sqlite')}`,
    });

    await migrateSqliteDatabase(handle.db, previousMigrationsFolder);
    await handle.client.batch(
      [
        {
          args: ['upgrade-user', 'upgrade@example.test', 'Upgrade Owner'],
          sql: 'insert into users (id, email, name) values (?, ?, ?)',
        },
        {
          args: ['upgrade-workspace', 'Upgrade Workspace', 'upgrade-workspace'],
          sql: 'insert into workspaces (id, name, slug) values (?, ?, ?)',
        },
        {
          args: ['upgrade-workspace', 'upgrade-user', 'owner'],
          sql: 'insert into workspace_members (workspace_id, user_id, role) values (?, ?, ?)',
        },
        {
          args: ['upgrade-table', 'upgrade-workspace', 'Upgrade table'],
          sql: 'insert into data_tables (id, workspace_id, name) values (?, ?, ?)',
        },
        {
          args: [
            'upgrade-column',
            'upgrade-workspace',
            'upgrade-table',
            'Result',
            'connector',
            'json',
            'a',
            '{"actionId":"domain_search","artifactSha256":null,"connectorId":"hunter","connectorVersion":"1.0.0","credentialId":null,"inputBindings":{"domain":{"kind":"literal","value":"example.com"}},"kind":"connector_action","outputValueType":"json","protocolVersion":"1.1","publisherKeyIds":[],"registrySha256":null,"runMode":"manual"}',
          ],
          sql: 'insert into columns (id, workspace_id, table_id, name, kind, value_type, position, configuration) values (?, ?, ?, ?, ?, ?, ?, ?)',
        },
        {
          args: [
            'upgrade-column',
            'upgrade-workspace',
            'upgrade-table',
            '1.0.0',
            '["api.hunter.io"]',
            'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            '1.1',
          ],
          sql: 'insert into connector_column_pins (column_id, workspace_id, table_id, connector_version, allowed_hosts, manifest_sha256, protocol_version) values (?, ?, ?, ?, ?, ?, ?)',
        },
        {
          args: ['upgrade-row', 'upgrade-workspace', 'upgrade-table', 'a'],
          sql: 'insert into rows (id, workspace_id, table_id, position) values (?, ?, ?, ?)',
        },
        {
          args: [
            'upgrade-cell',
            'upgrade-workspace',
            'upgrade-table',
            'upgrade-row',
            'upgrade-column',
          ],
          sql: 'insert into cells (id, workspace_id, table_id, row_id, column_id) values (?, ?, ?, ?, ?)',
        },
        {
          args: [
            'upgrade-run',
            'upgrade-workspace',
            'upgrade-cell',
            'hunter',
            '1.0.0',
            'domain_search',
            '{"domain":"example.com"}',
            'legacy-input-digest',
            '["api.hunter.io"]',
            '{"data":{"emails":[]}}',
          ],
          sql: 'insert into cell_runs (id, workspace_id, cell_id, connector_id, connector_version, action_id, input, input_fingerprint, allowed_hosts, output) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        },
      ],
      'write'
    );

    const beforeUpgrade = await handle.client.execute(
      "select name from sqlite_master where type = 'table' and name = 'worker_heartbeats'"
    );
    const beforeHeartbeatColumns = await handle.client.execute(
      'pragma table_info(worker_heartbeats)'
    );
    const beforePins = await handle.client.execute(
      "select name from sqlite_master where type = 'table' and name = 'connector_column_pins'"
    );
    expect(beforeUpgrade.rows).toHaveLength(1);
    expect(beforePins.rows).toHaveLength(1);
    expect(
      beforeHeartbeatColumns.rows.some(
        (column) => column.name === 'registry_sha256'
      )
    ).toBe(true);

    await migrateSqliteDatabase(handle.db, currentMigrationsFolder);
    await migrateSqliteDatabase(handle.db, previousMigrationsFolder);

    const user = await handle.client.execute({
      args: ['upgrade-user'],
      sql: 'select email from users where id = ?',
    });
    const migrationCount = await handle.client.execute(
      'select count(*) from __drizzle_migrations'
    );
    const addedTable = await handle.client.execute(
      "select name from sqlite_master where type = 'table' and name = 'workspace_connector_installs'"
    );
    const heartbeatColumns = await handle.client.execute(
      'pragma table_info(worker_heartbeats)'
    );
    const migratedRun = await handle.client.execute({
      args: ['upgrade-run'],
      sql: 'select output, protocol_version, manifest_sha256, result_outcome, evidence, observed_at from cell_runs where id = ?',
    });
    const migratedColumn = await handle.client.execute({
      args: ['upgrade-column'],
      sql: 'select configuration from columns where id = ?',
    });
    const migratedPin = await handle.client.execute({
      args: ['upgrade-column'],
      sql: 'select workspace_id, table_id, connector_version, allowed_hosts, manifest_sha256, artifact_sha256, registry_sha256, publisher_key_ids, protocol_version from connector_column_pins where column_id = ?',
    });
    const integrity = await handle.client.execute('PRAGMA quick_check');
    const foreignKeys = await handle.client.execute('PRAGMA foreign_key_check');

    expect(user.rows[0]?.[0]).toBe('upgrade@example.test');
    expect(Number(migrationCount.rows[0]?.[0])).toBe(15);
    expect(addedTable.rows).toHaveLength(1);
    expect(
      heartbeatColumns.rows.some((column) => column.name === 'registry_sha256')
    ).toBe(true);
    expect(migratedRun.rows[0]).toEqual({
      evidence: null,
      manifest_sha256: null,
      observed_at: null,
      output: '{"data":{"emails":[]}}',
      protocol_version: null,
      result_outcome: null,
    });
    expect(migratedColumn.rows[0]?.configuration).toContain(
      '"protocolVersion":"1.1"'
    );
    expect(migratedPin.rows[0]).toEqual({
      allowed_hosts: '["api.hunter.io"]',
      artifact_sha256: null,
      connector_version: '1.0.0',
      manifest_sha256:
        'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      protocol_version: '1.1',
      publisher_key_ids: '[]',
      registry_sha256: null,
      table_id: 'upgrade-table',
      workspace_id: 'upgrade-workspace',
    });
    expect(integrity.rows[0]?.[0]).toBe('ok');
    expect(foreignKeys.rows).toHaveLength(0);
  });
});

function createPreviousMigrationsFolder(directory: string): string {
  const destination = join(directory, 'previous-migrations');
  const metadataDirectory = join(destination, 'meta');
  mkdirSync(metadataDirectory, { recursive: true });

  const journal = JSON.parse(
    readFileSync(join(currentMigrationsFolder, 'meta', '_journal.json'), 'utf8')
  ) as { entries: Array<{ tag: string }>; [key: string]: unknown };
  const previousEntries = journal.entries.slice(0, -1);
  writeFileSync(
    join(metadataDirectory, '_journal.json'),
    `${JSON.stringify({ ...journal, entries: previousEntries }, null, 2)}\n`
  );

  for (const entry of previousEntries) {
    copyFileSync(
      join(currentMigrationsFolder, `${entry.tag}.sql`),
      join(destination, `${entry.tag}.sql`)
    );
  }
  return destination;
}
