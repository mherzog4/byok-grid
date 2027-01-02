import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const localSqliteUrlSchema = z
  .string()
  .refine(
    (value) => value === ':memory:' || value.startsWith('file:'),
    'SQLite URLs must use file: or :memory:.'
  );

export const sqliteDatabaseModeSchema = z
  .enum(['local', 'remote'])
  .default('local');

export const sqliteDatabaseConfigSchema = z
  .strictObject({
    authToken: z.string().min(1).optional(),
    mode: sqliteDatabaseModeSchema,
    url: z.union([localSqliteUrlSchema, z.url().startsWith('libsql://')]),
  })
  .superRefine((value, context) => {
    if (value.mode === 'remote' && !value.url.startsWith('libsql://')) {
      context.addIssue({
        code: 'custom',
        message: 'Remote database mode requires a libsql:// URL.',
        path: ['url'],
      });
    }
  });

export type SqliteDatabaseConfig = z.input<typeof sqliteDatabaseConfigSchema>;
export type ResolvedSqliteDatabaseConfig = z.output<
  typeof sqliteDatabaseConfigSchema
>;

export const DEFAULT_SQLITE_DATABASE_URL = 'file:./data/byok-table.sqlite';
export const LEGACY_SQLITE_DATABASE_URL = 'file:./data/byok-grid.sqlite';

export function defaultSqliteDatabaseUrl(
  cwd = process.cwd(),
  exists: (path: string) => boolean = existsSync
): string {
  const currentPath = resolve(cwd, 'data/byok-table.sqlite');
  const legacyPath = resolve(cwd, 'data/byok-grid.sqlite');
  const currentExists = exists(currentPath);
  const legacyExists = exists(legacyPath);
  if (currentExists && legacyExists) {
    throw new Error(
      'Both data/byok-table.sqlite and data/byok-grid.sqlite exist. Set SQLITE_DATABASE_URL to the database you intend to use.'
    );
  }
  if (!currentExists && legacyExists) return LEGACY_SQLITE_DATABASE_URL;
  return DEFAULT_SQLITE_DATABASE_URL;
}

export function defaultSqliteDatabaseFilePath(
  cwd = process.cwd(),
  exists: (path: string) => boolean = existsSync
): string {
  return defaultSqliteDatabaseUrl(cwd, exists).slice('file:'.length);
}
