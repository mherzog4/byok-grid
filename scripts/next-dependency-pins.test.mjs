import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(
  readFileSync(new URL('package.json', root), 'utf8')
);
const lock = JSON.parse(
  readFileSync(new URL('package-lock.json', root), 'utf8')
);

test('Next upgrades retain the PostCSS and sharp security pins', () => {
  const next = lock.packages['node_modules/next'];
  const overrides = manifest.overrides[`next@${next.version}`];
  assert.deepEqual(overrides, { postcss: '$postcss', sharp: '$sharp' });

  for (const name of ['postcss', 'sharp']) {
    const dependency =
      lock.packages[`node_modules/next/node_modules/${name}`] ??
      lock.packages[`node_modules/${name}`];
    assert.equal(dependency.version, manifest.dependencies[name]);
  }
});
