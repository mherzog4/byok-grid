import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const requiredHeaders = [
  'X-Content-Type-Options: nosniff',
  'X-Frame-Options: DENY',
  'Referrer-Policy: strict-origin-when-cross-origin',
  'Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()',
];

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

  const openGraphImage = readdirSync(outputDirectory, {
    withFileTypes: true,
  }).find(
    (entry) => entry.isFile() && entry.name.startsWith('opengraph-image')
  )?.name;
  if (!openGraphImage) {
    throw new Error('Marketing static export is missing its Open Graph image.');
  }
  const image = readFileSync(path.join(outputDirectory, openGraphImage));
  if (!image.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    throw new Error('Marketing Open Graph image is not a PNG file.');
  }

  const index = readFileSync(path.join(outputDirectory, 'index.html'), 'utf8');
  if (
    !index.includes('property="og:image"') ||
    !index.includes(openGraphImage)
  ) {
    throw new Error(
      'Marketing HTML does not reference the exported Open Graph image.'
    );
  }

  const robots = readFileSync(path.join(outputDirectory, 'robots.txt'), 'utf8');
  if (
    !robots.includes('User-Agent: *') ||
    !robots.includes('Sitemap: https://')
  ) {
    throw new Error('Marketing robots.txt is incomplete.');
  }

  const sitemap = readFileSync(
    path.join(outputDirectory, 'sitemap.xml'),
    'utf8'
  );
  if (!sitemap.includes('<urlset') || !sitemap.includes('<loc>https://')) {
    throw new Error('Marketing sitemap.xml is incomplete.');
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
