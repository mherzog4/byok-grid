import { defineConfig } from 'drizzle-kit';
import { defaultSqliteDatabaseFilePath } from './src/sqlite/config';

export default defineConfig({
  dbCredentials: {
    url: process.env.SQLITE_DATABASE_URL ?? defaultSqliteDatabaseFilePath(),
  },
  dialect: 'sqlite',
  out: './sqlite-migrations',
  schema: './src/sqlite/schema.ts',
  strict: true,
  verbose: true,
});
