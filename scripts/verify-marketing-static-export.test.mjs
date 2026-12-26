import assert from 'node:assert/strict';
import {
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { verifyMarketingStaticExport } from './verify-marketing-static-export.mjs';

function fixture() {
  const directory = mkdtempSync(path.join(tmpdir(), 'byok-grid-marketing-'));
  writeFileSync(
    path.join(directory, 'index.html'),
    '<meta property="og:image" content="/opengraph-image.png">'
  );
  writeFileSync(
    path.join(directory, 'opengraph-image.png'),
    Buffer.from('89504e470d0a1a0a', 'hex')
  );
  writeFileSync(path.join(directory, '404.html'), 'Not found');
  writeFileSync(
    path.join(directory, 'robots.txt'),
    'User-Agent: *\nAllow: /\nSitemap: https://example.test/sitemap.xml\n'
  );
  writeFileSync(
    path.join(directory, 'sitemap.xml'),
    '<urlset><url><loc>https://example.test/</loc></url></urlset>'
  );
  writeFileSync(
    path.join(directory, '_headers'),
    `/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()\n`
  );
  return directory;
}

test('accepts the complete static marketing contract', () => {
  const directory = fixture();
  try {
    assert.deepEqual(verifyMarketingStaticExport(directory), {
      openGraphImage: 'opengraph-image.png',
    });
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test('rejects an export without a static 404 page', () => {
  const directory = fixture();
  try {
    rmSync(path.join(directory, '404.html'));
    assert.throws(
      () => verifyMarketingStaticExport(directory),
      /missing 404.html/u
    );
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test('rejects an export without an Open Graph image', () => {
  const directory = fixture();
  try {
    rmSync(path.join(directory, 'opengraph-image.png'));
    assert.throws(
      () => verifyMarketingStaticExport(directory),
      /missing opengraph-image\.png/u
    );
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test('rejects an extensionless Open Graph image', () => {
  const directory = fixture();
  try {
    renameSync(
      path.join(directory, 'opengraph-image.png'),
      path.join(directory, 'opengraph-image')
    );
    assert.throws(
      () => verifyMarketingStaticExport(directory),
      /missing opengraph-image\.png/u
    );
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test('rejects security headers that do not cover every route', () => {
  const directory = fixture();
  try {
    const headersPath = path.join(directory, '_headers');
    writeFileSync(
      headersPath,
      readFileSync(headersPath, 'utf8').replace('/*', '/index.html')
    );
    assert.throws(
      () => verifyMarketingStaticExport(directory),
      /does not apply to every route/u
    );
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});
