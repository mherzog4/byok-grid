import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import {
  IMAGE_SMOKE_READY_MARKER,
  RELEASE_IMAGE_SMOKE_MARKER,
  verifyReleaseImageSmoke,
  verifyReleaseImageSmokeEvidence,
  verifyReleaseImageSmokeManifest,
} from './verify-release-image-smoke-lib.mjs';

const DIGEST = `sha256:${'a'.repeat(64)}`;
const releaseImages = JSON.parse(readFileSync('release-images.json', 'utf8'));
const releaseTargets = releaseImages.images.map((image) => image.target);

describe('multi-architecture release image smoke', () => {
  it('binds an exact image response to target, platform, and digest', () => {
    assert.deepEqual(
      verifyReleaseImageSmoke(imageResponse('web'), {
        expectedDigest: DIGEST,
        expectedPlatform: 'linux/amd64',
        expectedTarget: 'web',
        releaseTargets,
      }),
      {
        digest: DIGEST,
        marker: RELEASE_IMAGE_SMOKE_MARKER,
        platform: 'linux/amd64',
        target: 'web',
      }
    );
  });

  it('revalidates a packaged outer evidence record', () => {
    const evidence = {
      digest: DIGEST,
      marker: RELEASE_IMAGE_SMOKE_MARKER,
      platform: 'linux/arm64',
      target: 'web',
    };
    assert.deepEqual(
      verifyReleaseImageSmokeEvidence(evidence, {
        expectedDigest: DIGEST,
        expectedPlatform: 'linux/arm64',
        expectedTarget: 'web',
        releaseTargets,
      }),
      evidence
    );
    assert.throws(
      () =>
        verifyReleaseImageSmokeEvidence(
          { ...evidence, note: 'untrusted' },
          {
            expectedDigest: DIGEST,
            expectedPlatform: 'linux/arm64',
            expectedTarget: 'web',
            releaseTargets,
          }
        ),
      /unexpected fields/u
    );
    assert.throws(
      () =>
        verifyReleaseImageSmokeEvidence(
          { ...evidence, platform: 'linux/amd64' },
          {
            expectedDigest: DIGEST,
            expectedPlatform: 'linux/arm64',
            expectedTarget: 'web',
            releaseTargets,
          }
        ),
      /does not match/u
    );
  });

  it('accepts only a complete canonical consolidated manifest', () => {
    const expectedImages = [
      { digest: DIGEST, target: 'web' },
      { digest: `sha256:${'b'.repeat(64)}`, target: 'workflow-worker' },
    ];
    const records = expectedImages.flatMap(({ digest, target }) =>
      ['linux/amd64', 'linux/arm64'].map((platform) => ({
        digest,
        marker: RELEASE_IMAGE_SMOKE_MARKER,
        platform,
        target,
      }))
    );
    const manifest = `${records.map((record) => JSON.stringify(record)).join('\n')}\n`;
    assert.deepEqual(
      verifyReleaseImageSmokeManifest(manifest, { expectedImages }),
      records
    );
    assert.throws(
      () =>
        verifyReleaseImageSmokeManifest(
          `${records
            .toReversed()
            .map((record) => JSON.stringify(record))
            .join('\n')}\n`,
          { expectedImages }
        ),
      /canonical JSONL/u
    );
    assert.throws(
      () =>
        verifyReleaseImageSmokeManifest(
          `${records
            .slice(1)
            .map((record) => JSON.stringify(record))
            .join('\n')}\n`,
          { expectedImages }
        ),
      /wrong record count/u
    );
  });

  it('rejects malformed, mismatched, or expanded image output', () => {
    for (const raw of [
      'not-json',
      JSON.stringify({ marker: IMAGE_SMOKE_READY_MARKER, target: 'worker' }),
      JSON.stringify({
        debug: true,
        marker: IMAGE_SMOKE_READY_MARKER,
        target: 'web',
      }),
    ]) {
      assert.throws(
        () =>
          verifyReleaseImageSmoke(raw, {
            expectedDigest: DIGEST,
            expectedPlatform: 'linux/amd64',
            expectedTarget: 'web',
            releaseTargets,
          }),
        /valid JSON|expected release target|unexpected fields/u
      );
    }
  });

  it('rejects unknown targets, mutable digests, and unsupported platforms', () => {
    assert.throws(
      () =>
        verifyReleaseImageSmoke(imageResponse('unknown'), {
          expectedDigest: DIGEST,
          expectedPlatform: 'linux/amd64',
          expectedTarget: 'unknown',
          releaseTargets,
        }),
      /not a unique release target/u
    );
    assert.throws(
      () =>
        verifyReleaseImageSmoke(imageResponse('web'), {
          expectedDigest: 'latest',
          expectedPlatform: 'linux/amd64',
          expectedTarget: 'web',
          releaseTargets,
        }),
      /lowercase sha256 digest/u
    );
    assert.throws(
      () =>
        verifyReleaseImageSmoke(imageResponse('web'), {
          expectedDigest: DIGEST,
          expectedPlatform: 'linux/s390x',
          expectedTarget: 'web',
          releaseTargets,
        }),
      /linux\/amd64 or linux\/arm64/u
    );
  });

  it('emits one bounded evidence record through the stdin CLI', () => {
    const result = spawnSync(
      process.execPath,
      [
        'scripts/verify-release-image-smoke.mjs',
        'workflow-worker',
        'linux/arm64',
        DIGEST,
      ],
      { encoding: 'utf8', input: imageResponse('workflow-worker') }
    );
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.deepEqual(JSON.parse(result.stdout), {
      digest: DIGEST,
      marker: RELEASE_IMAGE_SMOKE_MARKER,
      platform: 'linux/arm64',
      target: 'workflow-worker',
    });
  });

  it('does not echo untrusted image output on CLI failure', () => {
    const result = spawnSync(
      process.execPath,
      ['scripts/verify-release-image-smoke.mjs', 'web', 'linux/amd64', DIGEST],
      { encoding: 'utf8', input: 'operator-secret-smoke-output' }
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /must be valid JSON/u);
    assert.doesNotMatch(result.stderr, /operator-secret/u);
    assert.equal(result.stdout, '');
  });

  it('executes every shell-owned image entrypoint without configuration', () => {
    const entries = [
      ['web', 'scripts/container/web-entrypoint.sh'],
      ['workflow-worker', 'scripts/container/workflow-worker-entrypoint.sh'],
      ['migration', 'scripts/container/migration-entrypoint.sh'],
      ['maintenance', 'scripts/container/maintenance-entrypoint.sh'],
    ];
    for (const [target, path] of entries) {
      const result = spawnSync('sh', [path, '--image-smoke'], {
        encoding: 'utf8',
        env: { PATH: process.env.PATH },
      });
      assert.equal(result.status, 0, `${target}: ${result.stderr}`);
      assert.equal(result.stderr, '');
      assert.deepEqual(JSON.parse(result.stdout), {
        marker: IMAGE_SMOKE_READY_MARKER,
        target,
      });
    }
  });

  it('loads Effect and the connector registry from the workflow-worker module context', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'byok-grid-worker-smoke-'));
    const effectDirectory = join(
      fixtureRoot,
      'apps/workflow-worker/node_modules/effect'
    );
    const connectorsDirectory = join(
      fixtureRoot,
      'node_modules/@byok-table/connectors'
    );
    const catalogPath = join(connectorsDirectory, 'catalog/hunter-1.0.0.json');
    const effectSentinel = join(fixtureRoot, 'effect-imported');
    const connectorSentinel = join(fixtureRoot, 'connector-imported');
    try {
      mkdirSync(effectDirectory, { recursive: true });
      mkdirSync(join(connectorsDirectory, 'src'), { recursive: true });
      mkdirSync(join(connectorsDirectory, 'catalog'), { recursive: true });
      symlinkSync(
        resolve('node_modules/tsx'),
        join(fixtureRoot, 'node_modules/tsx'),
        'dir'
      );
      writeFileSync(
        join(effectDirectory, 'package.json'),
        JSON.stringify({
          exports: './index.js',
          name: 'effect',
          type: 'module',
        })
      );
      writeFileSync(
        join(effectDirectory, 'index.js'),
        "import { writeFileSync } from 'node:fs'; writeFileSync(process.env.EFFECT_IMPORT_SENTINEL, 'imported');\n"
      );
      writeFileSync(
        join(connectorsDirectory, 'package.json'),
        JSON.stringify({
          exports: './src/index.js',
          name: '@byok-table/connectors',
          type: 'module',
        })
      );
      writeFileSync(
        join(connectorsDirectory, 'src/index.js'),
        "import manifest from '../catalog/hunter-1.0.0.json' with { type: 'json' }; import { writeFileSync } from 'node:fs'; writeFileSync(process.env.CONNECTOR_IMPORT_SENTINEL, manifest.id);\n"
      );
      writeFileSync(catalogPath, JSON.stringify({ id: 'hunter' }));

      assert.equal(existsSync(join(fixtureRoot, 'node_modules/effect')), false);
      assert.equal(existsSync(effectDirectory), true);

      const smoke = () =>
        spawnSync(
          'sh',
          [
            resolve('scripts/container/workflow-worker-entrypoint.sh'),
            '--image-smoke',
          ],
          {
            cwd: fixtureRoot,
            encoding: 'utf8',
            env: {
              CONNECTOR_IMPORT_SENTINEL: connectorSentinel,
              EFFECT_IMPORT_SENTINEL: effectSentinel,
              PATH: process.env.PATH,
            },
          }
        );
      const result = smoke();
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stderr, '');
      assert.deepEqual(JSON.parse(result.stdout), {
        marker: IMAGE_SMOKE_READY_MARKER,
        target: 'workflow-worker',
      });
      assert.equal(readFileSync(effectSentinel, 'utf8'), 'imported');
      assert.equal(readFileSync(connectorSentinel, 'utf8'), 'hunter');

      rmSync(catalogPath);
      const missingCatalogResult = smoke();
      assert.notEqual(missingCatalogResult.status, 0);
      assert.match(missingCatalogResult.stderr, /ERR_MODULE_NOT_FOUND/u);
      assert.equal(missingCatalogResult.stdout, '');

      const dockerfile = readFileSync('Dockerfile', 'utf8');
      assert.match(
        dockerStage(dockerfile, 'worker-dependencies'),
        /npm prune --omit=dev[\s\S]*npm uninstall[\s\S]*mkdir -p \/app\/apps\/workflow-worker\/node_modules/u
      );
      const workflowWorkerModulesCopy =
        /COPY --from=worker-dependencies --chown=node:node \/app\/apps\/workflow-worker\/node_modules \.\/apps\/workflow-worker\/node_modules/u;
      assert.match(
        dockerStage(dockerfile, 'workflow-worker'),
        workflowWorkerModulesCopy
      );
      for (const target of [
        'worker-runtime',
        'analytics-projector',
        'migration',
        'maintenance',
      ]) {
        assert.doesNotMatch(
          dockerStage(dockerfile, target),
          workflowWorkerModulesCopy
        );
      }
      assert.match(
        dockerfile,
        /COPY --from=worker-dependencies --chown=node:node \/app\/packages\/connectors\/node_modules \.\/packages\/connectors\/node_modules/u
      );
      const connectorCatalogCopy =
        /COPY --chown=node:node packages\/connectors\/catalog packages\/connectors\/catalog/u;
      assert.match(
        dockerStage(dockerfile, 'worker-runtime'),
        connectorCatalogCopy
      );
      for (const target of [
        'workflow-worker',
        'analytics-projector',
        'migration',
        'maintenance',
      ]) {
        assert.doesNotMatch(
          dockerStage(dockerfile, target),
          connectorCatalogCopy
        );
      }
    } finally {
      rmSync(fixtureRoot, { force: true, recursive: true });
    }
  });

  it('loads the analytics projector production module graph in smoke mode', () => {
    const result = spawnSync(
      process.execPath,
      [
        '--import',
        'tsx',
        'apps/analytics-projector/src/index.ts',
        '--image-smoke',
      ],
      { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.deepEqual(JSON.parse(result.stdout), {
      marker: IMAGE_SMOKE_READY_MARKER,
      target: 'analytics-projector',
    });
  });

  it('upgrades installed Debian security packages in both runtime bases', () => {
    const dockerfile = readFileSync('Dockerfile', 'utf8');
    const securityPackages = [
      'bsdutils',
      'libblkid1',
      'libc-bin',
      'libc6',
      'libmount1',
      'libpam-modules',
      'libpam-modules-bin',
      'libpam-runtime',
      'libpam0g',
      'libsmartcols1',
      'libuuid1',
      'libzstd1',
      'login',
      'mount',
      'passwd',
      'util-linux',
      'util-linux-extra',
      'zlib1g',
    ];
    for (const target of ['node-runtime', 'connector-runner']) {
      const upgrade =
        /apt-get install --only-upgrade --yes --no-install-recommends \\\n([\s\S]*?) &&/u.exec(
          dockerStage(dockerfile, target)
        );
      assert.ok(upgrade, `${target}: missing targeted security upgrades`);
      const packages = upgrade[1].replaceAll('\\\n', ' ').trim().split(/\s+/u);
      for (const name of securityPackages) {
        assert.ok(
          packages.includes(name),
          `${target}: missing upgrade ${name}`
        );
      }
    }
  });

  it('keeps the release matrix and workflow smoke contract closed', () => {
    assert.equal(releaseImages.schemaVersion, 1);
    assert.deepEqual(releaseTargets.sort(), [
      'airbyte-destination',
      'analytics-projector',
      'connector-runner',
      'maintenance',
      'migration',
      'web',
      'workflow-worker',
    ]);
    const workflow = readFileSync('.github/workflows/release.yml', 'utf8');
    for (const fragment of [
      'docker/setup-docker-action@3f1ab1ab0e29231562e4db4ca600c1a49653bac6',
      'version: v29.6.2',
      '"containerd-snapshotter": true',
      'set -euo pipefail',
      'for platform in linux/amd64 linux/arm64',
      '--pull=always',
      '--network=none',
      '--read-only',
      '--cap-drop=ALL',
      '--security-opt=no-new-privileges',
      '--pids-limit=64',
      '--image-smoke',
      'scripts/verify-release-image-smoke.mjs',
      'release-smoke-${{ matrix.target }}',
      'pattern: release-smoke-*',
      '--smoke-dir release-smoke',
    ]) {
      assert.ok(workflow.includes(fragment), `missing workflow: ${fragment}`);
    }
    assert.doesNotMatch(workflow, /smoke_output=/u);

    const dockerfile = readFileSync('Dockerfile', 'utf8');
    assert.match(
      dockerfile,
      /FROM \$\{NODE_IMAGE\} AS node-runtime[\s\S]*?rm -rf \/usr\/local\/lib\/node_modules\/npm[\s\S]*?FROM node-runtime AS worker-runtime[\s\S]*?ENV TSX_DISABLE_CACHE=1/u
    );
  });
});

function imageResponse(target) {
  return JSON.stringify({ marker: IMAGE_SMOKE_READY_MARKER, target });
}

function dockerStage(dockerfile, target) {
  const marker = ` AS ${target}\n`;
  const start = dockerfile.indexOf(marker);
  assert.notEqual(start, -1, `missing Dockerfile stage: ${target}`);
  const bodyStart = start + marker.length;
  const end = dockerfile.indexOf('\nFROM ', bodyStart);
  return dockerfile.slice(bodyStart, end === -1 ? undefined : end);
}
