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

for (const [name, version] of Object.entries(manifest.overrides)) {
  if (typeof version !== 'string') continue;

  test(`${name} security override matches every locked copy`, () => {
    const copies = Object.entries(lock.packages).filter(([path]) =>
      path.endsWith(`node_modules/${name}`)
    );
    assert.ok(copies.length > 0, `No locked copy of ${name}`);
    for (const [path, dependency] of copies) {
      assert.equal(dependency.version, version, path);
    }
  });
}
