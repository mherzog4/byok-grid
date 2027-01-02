import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseMasterKeyRing } from '@byok-table/security';
import { sqliteDatabaseModeSchema } from '@byok-table/db';
import { withBrandedEnvironment } from '@byok-table/domain';
import { z } from 'zod';

const rootEnvFile = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../.env'
);
if (existsSync(rootEnvFile)) loadEnvFile(rootEnvFile);

const optionalSecret = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().min(1).optional()
);

export const workflowWorkerConfig = z
  .object({
    AUTOMATIC_RUN_MAX_PER_ROW_CHANGE: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(10),
    AUTOMATIC_WRITEBACK_MAX_PER_ROW_CHANGE: z.coerce
      .number()
      .int()
      .min(1)
      .max(50)
      .default(5),
    BULK_RUN_EXPANSION_CHUNK_SIZE: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(50),
    BYOK_TABLE_METRICS_ENABLED: z.enum(['true', 'false']).default('true'),
    BYOK_TABLE_METRICS_PORT: z.coerce
      .number()
      .int()
      .min(1024)
      .max(65_535)
      .default(8002),
    BYOK_TABLE_MASTER_KEY: z.string().min(1),
    BYOK_TABLE_MASTER_KEY_ID: z.string().min(1),
    BYOK_TABLE_ADDITIONAL_MASTER_KEYS: optionalSecret,
    BYOK_TABLE_DATABASE_MODE: sqliteDatabaseModeSchema,
    CONNECTOR_RUNNER_SHARED_SECRET: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().min(32).optional()
    ),
    CONNECTOR_RUNNER_URL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.url().optional()
    ),
    HATCHET_CLIENT_API_URL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.url().optional()
    ),
    HATCHET_CLIENT_HOST_PORT: optionalSecret,
    HATCHET_CLIENT_TLS_STRATEGY: z.enum(['none', 'tls']).default('none'),
    HATCHET_CLIENT_TOKEN: optionalSecret,
    HATCHET_CLIENT_WORKER_HEALTHCHECK_ENABLED: z
      .enum(['true', 'false'])
      .default('true'),
    HATCHET_CLIENT_WORKER_HEALTHCHECK_PORT: z.coerce
      .number()
      .int()
      .min(1024)
      .max(65_535)
      .default(8001),
    SQLITE_AUTH_TOKEN: optionalSecret,
    SQLITE_DATABASE_URL: z
      .string()
      .refine(
        (value) => value.startsWith('file:') || value.startsWith('libsql://'),
        'The workflow worker requires a file: or libsql:// SQLite URL.'
      ),
    SOURCE_SCHEDULER_POLL_SECONDS: z.coerce
      .number()
      .int()
      .min(5)
      .max(300)
      .default(30),
    WORKFLOW_EXECUTION_DRIVER: z.enum(['local', 'hatchet']).default('local'),
    WORKFLOW_DISPATCH_POLL_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(30_000)
      .default(1_000),
  })
  .superRefine((value, context) => {
    if (value.WORKFLOW_EXECUTION_DRIVER === 'hatchet') {
      for (const field of [
        'HATCHET_CLIENT_API_URL',
        'HATCHET_CLIENT_HOST_PORT',
        'HATCHET_CLIENT_TOKEN',
      ] as const) {
        if (!value[field]) {
          context.addIssue({
            code: 'custom',
            message: `${field} is required when the Hatchet execution driver is enabled.`,
            path: [field],
          });
        }
      }
    }

    if (
      value.BYOK_TABLE_METRICS_ENABLED === 'true' &&
      value.BYOK_TABLE_METRICS_PORT ===
        value.HATCHET_CLIENT_WORKER_HEALTHCHECK_PORT
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'The BYOK Table application metrics port must differ from Hatchet health port.',
        path: ['BYOK_TABLE_METRICS_PORT'],
      });
    }

    try {
      parseMasterKeyRing(
        value.BYOK_TABLE_MASTER_KEY_ID,
        value.BYOK_TABLE_MASTER_KEY,
        value.BYOK_TABLE_ADDITIONAL_MASTER_KEYS
      );
    } catch {
      context.addIssue({
        code: 'custom',
        message:
          'The current and additional master-key configuration is invalid.',
        path: ['BYOK_TABLE_MASTER_KEY'],
      });
    }

    if (
      Boolean(value.CONNECTOR_RUNNER_SHARED_SECRET) !==
      Boolean(value.CONNECTOR_RUNNER_URL)
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'Connector runner URL and shared secret must be configured together.',
        path: ['CONNECTOR_RUNNER_URL'],
      });
    }

    if (
      value.BYOK_TABLE_DATABASE_MODE === 'remote' &&
      !value.SQLITE_DATABASE_URL.startsWith('libsql://')
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Remote database mode requires a libsql:// URL.',
        path: ['SQLITE_DATABASE_URL'],
      });
    }
  })
  .parse(withBrandedEnvironment(process.env));
