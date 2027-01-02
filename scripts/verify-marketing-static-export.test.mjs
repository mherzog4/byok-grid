import assert from 'node:assert/strict';
import {
  mkdirSync,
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
  const directory = mkdtempSync(path.join(tmpdir(), 'byok-table-marketing-'));
  writeFileSync(
    path.join(directory, 'index.html'),
    [
      '<link rel="canonical" href="https://mattherzog.xyz/byok-table">',
      '<meta property="og:image" content="https://mattherzog.xyz/byok-table/og.png">',
      '<script type="application/ld+json">{"@type":"FAQPage"}</script>',
      '<script async src="https://www.googletagmanager.com/gtag/js?id=G-HL9MPBDDRB"></script>',
      "<script>gtag('config', 'G-HL9MPBDDRB')</script>",
      '<link rel="stylesheet" href="/byok-table/_next/static/css/app.css">',
    ].join('')
  );
  writeFileSync(
    path.join(directory, 'og.png'),
    Buffer.from('89504e470d0a1a0a', 'hex')
  );
  writeFileSync(path.join(directory, '404.html'), 'Not found');
  writeFileSync(
    path.join(directory, 'robots.txt'),
    'User-Agent: *\nAllow: /\nSitemap: https://mattherzog.xyz/byok-table/sitemap.xml\n'
  );
  writeFileSync(
    path.join(directory, 'sitemap.xml'),
    '<urlset><url><loc>https://mattherzog.xyz/byok-table</loc></url></urlset>'
  );
  writeFileSync(
    path.join(directory, '_headers'),
    `/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()\n`
  );
  mkdirSync(path.join(directory, 'byok-table'));
  writeFileSync(
    path.join(directory, 'byok-table', 'index.html'),
    readFileSync(path.join(directory, 'index.html'))
  );
  writeFileSync(
    path.join(directory, 'byok-table', 'og.png'),
    Buffer.from('89504e470d0a1a0a', 'hex')
  );
  return directory;
}

test('accepts the complete static marketing contract', () => {
  const directory = fixture();
  try {
    assert.deepEqual(verifyMarketingStaticExport(directory), {
      openGraphImage: 'og.png',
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
    rmSync(path.join(directory, 'og.png'));
    assert.throws(
      () => verifyMarketingStaticExport(directory),
      /missing og\.png/u
    );
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test('rejects an extensionless Open Graph image', () => {
  const directory = fixture();
  try {
    renameSync(path.join(directory, 'og.png'), path.join(directory, 'og'));
    assert.throws(
      () => verifyMarketingStaticExport(directory),
      /missing og\.png/u
    );
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test('rejects a canonical URL that only contains the expected host as a substring', () => {
  const directory = fixture();
  try {
    writeFileSync(
      path.join(directory, 'index.html'),
      [
        '<link rel="canonical" href="https://evil.example/https://mattherzog.xyz/byok-table">',
        '<meta property="og:image" content="https://mattherzog.xyz/byok-table/og.png">',
        '<script type="application/ld+json">{"@type":"FAQPage"}</script>',
        '<script async src="https://www.googletagmanager.com/gtag/js?id=G-HL9MPBDDRB"></script>',
        "<script>gtag('config', 'G-HL9MPBDDRB')</script>",
        '<link rel="stylesheet" href="/byok-table/_next/static/css/app.css">',
      ].join('')
    );
    assert.throws(
      () => verifyMarketingStaticExport(directory),
      /missing \/byok-table canonical/u
    );
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test('rejects an export without the GA4 measurement snippet', () => {
  const directory = fixture();
  try {
    writeFileSync(
      path.join(directory, 'index.html'),
      [
        '<link rel="canonical" href="https://mattherzog.xyz/byok-table">',
        '<meta property="og:image" content="https://mattherzog.xyz/byok-table/og.png">',
        '<script type="application/ld+json">{"@type":"FAQPage"}</script>',
        '<link rel="stylesheet" href="/byok-table/_next/static/css/app.css">',
      ].join('')
    );
    assert.throws(
      () => verifyMarketingStaticExport(directory),
      /GA4 measurement/u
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
