import { describe, expect, it } from 'vitest';
import { defaultSqliteDatabaseUrl, sqliteDatabaseConfigSchema } from './config';

describe('SQLite database deployment mode', () => {
  it('keeps local SQLite available by default', () => {
    expect(
      sqliteDatabaseConfigSchema.parse({ url: 'file:./data/byok-table.sqlite' })
    ).toMatchObject({
      mode: 'local',
      url: 'file:./data/byok-table.sqlite',
    });
  });

  it('uses the current default path when neither database file exists', () => {
    expect(
      defaultSqliteDatabaseUrl('/tmp/byok-table-default', () => false)
    ).toBe('file:./data/byok-table.sqlite');
  });

  it('keeps using a legacy SQLite file when only that file exists', () => {
    expect(
      defaultSqliteDatabaseUrl('/tmp/byok-table-legacy', (path) =>
        path.endsWith('byok-grid.sqlite')
      )
    ).toBe('file:./data/byok-grid.sqlite');
  });

  it('fails clearly when both current and legacy SQLite files exist', () => {
    expect(() =>
      defaultSqliteDatabaseUrl('/tmp/byok-table-both', () => true)
    ).toThrow(
      'Both data/byok-table.sqlite and data/byok-grid.sqlite exist. Set SQLITE_DATABASE_URL to the database you intend to use.'
    );
  });

  it('accepts remote mode only with libSQL transport', () => {
    expect(
      sqliteDatabaseConfigSchema.parse({
        mode: 'remote',
        url: 'libsql://database.example.test',
      })
    ).toMatchObject({
      mode: 'remote',
      url: 'libsql://database.example.test',
    });

    const secretBearingUrl = 'file:./do-not-expose-this-path.sqlite';
    const result = sqliteDatabaseConfigSchema.safeParse({
      mode: 'remote',
      url: secretBearingUrl,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContainEqual(
        expect.objectContaining({
          message: 'Remote database mode requires a libsql:// URL.',
          path: ['url'],
        })
      );
      expect(result.error.message).not.toContain(secretBearingUrl);
    }
  });
});
