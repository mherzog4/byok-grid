import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { productionDomainForStage } from '../deploy/alchemy/stage.mjs';

const packageJson = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
);
const stack = readFileSync(
  new URL('../deploy/alchemy/alchemy.run.ts', import.meta.url),
  'utf8'
);
const ciWorkflow = readFileSync(
  new URL('../.github/workflows/ci.yml', import.meta.url),
  'utf8'
);

test('only prod can attach the configured marketing domain', () => {
  assert.equal(
    productionDomainForStage('prod', 'www.example.test'),
    'www.example.test'
  );
  assert.equal(
    productionDomainForStage('pr-82', 'www.example.test'),
    undefined
  );
  assert.equal(
    productionDomainForStage('staging', 'www.example.test'),
    undefined
  );
});

test('rejects non-hostname production domain values', () => {
  assert.throws(
    () => productionDomainForStage('prod', 'https://www.example.test/path'),
    /hostname without a protocol/u
  );
  for (const domain of ['localhost', 'bad_domain.test', '-bad.example.test']) {
    assert.throws(
      () => productionDomainForStage('prod', domain),
      /valid hostname/u
    );
  }
});

test('Alchemy scripts do not bypass interactive approval', () => {
  for (const name of [
    'alchemy:dev',
    'alchemy:plan',
    'alchemy:deploy',
    'alchemy:destroy',
  ]) {
    const command = packageJson.scripts[name];
    assert.equal(typeof command, 'string');
    assert.doesNotMatch(command, /(?:^|\s)(?:--yes|-y)(?:\s|$)/u);
  }
});

test('CI checks the profile without cloud operations', () => {
  assert.match(ciWorkflow, /npm run alchemy:typecheck/u);
  assert.match(ciWorkflow, /npm run marketing:verify-static/u);
  assert.doesNotMatch(ciWorkflow, /npm run alchemy:(?:plan|deploy|destroy)/u);
});

test('the static marketing stack has no product data or secret bindings', () => {
  for (const forbidden of [
    'SQLITE_DATABASE_URL',
    'SQLITE_AUTH_TOKEN',
    'BYOK_GRID_MASTER_KEY',
    'HATCHET_CLIENT_TOKEN',
    'connector-runner',
    'apps/web',
  ]) {
    assert.doesNotMatch(stack, new RegExp(forbidden, 'u'));
  }
  assert.doesNotMatch(stack, /\bmain\s*:/u);
  assert.match(stack, /Cloudflare\.Website\.StaticSite/u);
  assert.match(
    stack,
    /dev \? Alchemy\.localState\(\) : Cloudflare\.state\(\)/u
  );
  assert.match(stack, /port: 8788/u);
});
