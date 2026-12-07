import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const repository = resolve(import.meta.dirname, '..');

function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
}

function verify(cwd) {
  return spawnSync(process.execPath, ['scripts/verify-release-version.mjs'], {
    cwd,
    encoding: 'utf8',
  });
}

test('allows post-stable changes but re-verifies a stable tag at HEAD', (t) => {
  const fixture = mkdtempSync(join(tmpdir(), 'byok-grid-post-stable-'));
  t.after(() => rmSync(fixture, { force: true, recursive: true }));

  git(fixture, 'clone', '--quiet', '--shared', repository, '.');
  git(fixture, 'checkout', '--quiet', 'v0.1.0');
  copyFileSync(
    join(repository, 'scripts/verify-release-version.mjs'),
    join(fixture, 'scripts/verify-release-version.mjs')
  );
  copyFileSync(
    join(repository, '.github/workflows/release.yml'),
    join(fixture, '.github/workflows/release.yml')
  );
  git(fixture, 'config', 'user.name', 'Release verifier test');
  git(fixture, 'config', 'user.email', 'release-verifier@example.test');
  writeFileSync(
    join(fixture, 'docs/post-stable-maintenance.md'),
    '# Post-stable maintenance\n'
  );
  git(fixture, 'add', 'docs/post-stable-maintenance.md');
  git(fixture, 'commit', '--quiet', '-m', 'docs: post-stable maintenance');

  const postStable = verify(fixture);
  assert.equal(
    postStable.status,
    0,
    `${postStable.stdout}\n${postStable.stderr}`
  );

  git(fixture, 'tag', '--force', 'v0.1.0');
  const taggedHead = verify(fixture);
  assert.equal(taggedHead.status, 1);
  assert.match(taggedHead.stderr, /outside the release-only allowlist/u);
});
