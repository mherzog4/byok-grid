import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const requiredHeaders = [
  'X-Content-Type-Options: nosniff',
  'X-Frame-Options: DENY',
  'Referrer-Policy: strict-origin-when-cross-origin',
  'Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()',
];

const defaultCanonicalUrl = 'https://mattherzog.xyz/byok-table';

function firstCapture(text, pattern) {
  return text.match(pattern)?.[1];
}

export function verifyMarketingStaticExport(outputDirectory) {
  for (const file of [
    'index.html',
    '404.html',
    'robots.txt',
    'sitemap.xml',
    '_headers',
  ]) {
    if (!existsSync(path.join(outputDirectory, file))) {
      throw new Error(`Marketing static export is missing ${file}.`);
    }
  }

  const openGraphImage = 'og.png';
  if (!existsSync(path.join(outputDirectory, openGraphImage))) {
    throw new Error('Marketing static export is missing og.png.');
  }
  const image = readFileSync(path.join(outputDirectory, openGraphImage));
  if (!image.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    throw new Error('Marketing Open Graph image is not a PNG file.');
  }

  const index = readFileSync(path.join(outputDirectory, 'index.html'), 'utf8');
  const exportedOpenGraphImage = firstCapture(
    index,
    /<meta\s+property="og:image"\s+content="([^"]+)"/u
  );

  const exportedCanonical = firstCapture(
    index,
    /<link\s+rel="canonical"\s+href="([^"]+)"/u
  );
  const canonical = exportedCanonical
    ? URL.parse(exportedCanonical)
    : undefined;
  if (
    !canonical ||
    canonical.protocol !== 'https:' ||
    canonical.pathname !== '/byok-table' ||
    !index.includes('application/ld+json') ||
    !index.includes('FAQPage') ||
    !index.includes('"/byok-table/') ||
    !index.includes(
      'https://www.googletagmanager.com/gtag/js?id=G-HL9MPBDDRB'
    ) ||
    !index.includes("gtag('config', 'G-HL9MPBDDRB')")
  ) {
    throw new Error(
      'Marketing HTML is missing /byok-table canonical, JSON-LD, GA4 measurement, or asset metadata.'
    );
  }

  const canonicalUrl = canonical.toString().replace(/\/$/u, '');
  if (exportedOpenGraphImage !== `${canonicalUrl}/og.png`) {
    throw new Error(
      'Marketing HTML does not reference the exported Open Graph image.'
    );
  }

  const robots = readFileSync(path.join(outputDirectory, 'robots.txt'), 'utf8');
  const robotsSitemap = firstCapture(robots, /^Sitemap:\s+(\S+)\s*$/mu);
  if (
    !robots.includes('User-Agent: *') ||
    robotsSitemap !== `${canonicalUrl}/sitemap.xml`
  ) {
    throw new Error('Marketing robots.txt is incomplete.');
  }

  const sitemap = readFileSync(
    path.join(outputDirectory, 'sitemap.xml'),
    'utf8'
  );
  const sitemapLoc = firstCapture(sitemap, /<loc>([^<]+)<\/loc>/u);
  if (!sitemap.includes('<urlset') || sitemapLoc !== canonicalUrl) {
    throw new Error('Marketing sitemap.xml is incomplete.');
  }

  if (
    !process.env.NEXT_PUBLIC_SITE_URL?.trim() &&
    !process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL?.trim() &&
    canonicalUrl !== defaultCanonicalUrl
  ) {
    throw new Error(
      'Marketing HTML canonical URL must default to https://mattherzog.xyz/byok-table.'
    );
  }

  const nestedIndex = path.join(outputDirectory, 'byok-table', 'index.html');
  const nestedOpenGraphImage = path.join(
    outputDirectory,
    'byok-table',
    'og.png'
  );
  if (!existsSync(nestedIndex) || !existsSync(nestedOpenGraphImage)) {
    throw new Error(
      'Marketing static export is missing the /byok-table host tree.'
    );
  }

  const headers = readFileSync(path.join(outputDirectory, '_headers'), 'utf8');
  if (!headers.includes('/*')) {
    throw new Error('Marketing _headers does not apply to every route.');
  }
  for (const header of requiredHeaders) {
    if (!headers.includes(header)) {
      throw new Error(`Marketing _headers is missing ${header}.`);
    }
  }

  return { openGraphImage };
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : undefined;
if (invokedPath === fileURLToPath(import.meta.url)) {
  const outputDirectory = path.resolve(process.argv[2] ?? 'apps/marketing/out');
  const result = verifyMarketingStaticExport(outputDirectory);
  process.stdout.write(
    `Verified marketing static export (${result.openGraphImage}).\n`
  );
}
