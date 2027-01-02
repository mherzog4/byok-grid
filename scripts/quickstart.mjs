#!/usr/bin/env node
// One-minute start: env → migrate → app + worker → sample table with a keyless demo column.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadEnvFile } from 'node:process';

const root = path.resolve(import.meta.dirname, '..');
const envFile = path.join(root, '.env');
// ponytail: fixed port; turbo does not pass PORT through to `next dev`.
const baseUrl = 'http://localhost:3000';

if (!existsSync(envFile)) {
  const dataDir = path.join(root, 'data');
  mkdirSync(dataDir, { recursive: true });
  const template = readFileSync(path.join(root, '.env.example'), 'utf8')
    .replace(
      /^BYOK_TABLE_MASTER_KEY=$/m,
      `BYOK_TABLE_MASTER_KEY=${randomBytes(32).toString('base64')}`
    )
    .replace(/^BYOK_TABLE_PUBLIC_URL=$/m, `BYOK_TABLE_PUBLIC_URL=${baseUrl}`)
    // Absolute path: the web app, worker, and migrator run from different directories.
    .replace(
      /^SQLITE_DATABASE_URL=.*$/m,
      `SQLITE_DATABASE_URL=file:${path.join(dataDir, 'byok-table.sqlite')}`
    );
  writeFileSync(envFile, template, { mode: 0o600 });
  console.log('Created .env with a new local master key.');
}
loadEnvFile(envFile);

const migrate = spawnSync('npm', ['run', 'db:migrate'], {
  cwd: root,
  env: process.env,
  stdio: 'inherit',
});
if (migrate.status !== 0) process.exit(migrate.status ?? 1);

// detached: the app gets its own process group, so stop() reaches turbo, next, and the worker.
const app = spawn('npm', ['run', 'dev:workflows'], {
  cwd: root,
  detached: true,
  env: process.env,
  stdio: 'inherit',
});
const stop = () => {
  try {
    process.kill(-app.pid, 'SIGINT');
  } catch {}
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
app.on('exit', (code) => process.exit(code ?? 0));

try {
  await waitForHealth();
} catch (error) {
  console.error(error.message);
  stop();
  process.exit(1);
}
await seedSample().catch((error) =>
  console.error(`Sample data was not added: ${error.message}`)
);
console.log(
  `\nbyok-table is ready: ${baseUrl}/app\nThe "Demo data" column runs with no key. Click Run, or "Try 5 rows".\n`
);

async function waitForHealth() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      if ((await fetch(`${baseUrl}/api/health`)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('The app did not start in 120 seconds.');
}

async function api(method, route, body) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    ...(body
      ? {
          body: JSON.stringify(body),
          headers: { 'content-type': 'application/json' },
        }
      : {}),
  });
  const json = await response.json();
  if (!response.ok)
    throw new Error(json.error ?? `HTTP ${response.status} on ${route}`);
  return json;
}

async function seedSample() {
  const [workspace] = await api('GET', '/api/workspaces');
  const [table] = await api('GET', `/api/workspaces/${workspace.id}/tables`);
  const base = `/api/workspaces/${workspace.id}/tables/${table.id}`;
  const snapshot = await api('GET', `${base}?limit=1`);
  if (snapshot.rows.length > 0) return; // only seed an empty starter table
  const domain =
    snapshot.columns.find((column) => /domain/i.test(column.name)) ??
    (await api('POST', `${base}/columns/input`, {
      name: 'Domain',
      valueType: 'text',
    }));
  for (const value of [
    'acme.com',
    'globex.com',
    'initech.com',
    'umbrella.com',
    'hooli.com',
  ]) {
    const row = await api('POST', `${base}/rows`, {});
    await api('PUT', `${base}/rows/${row.id}/cells/${domain.id}`, {
      expectedVersion: 0,
      value: { type: 'text', value },
    });
  }
  await api('POST', `${base}/columns/connector`, {
    actionId: 'company_lookup',
    connectorId: 'demo',
    credentialId: null,
    inputBindings: { domain: { columnId: domain.id, kind: 'column' } },
    name: 'Demo data',
  });
  console.log('Added 5 sample rows and a keyless "Demo data" column.');
}
