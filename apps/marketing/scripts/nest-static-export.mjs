import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const marketingRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const outputDirectory = path.join(marketingRoot, 'out');
const nestedDirectory = path.join(outputDirectory, 'byok-grid');

if (!existsSync(path.join(outputDirectory, 'index.html'))) {
  throw new Error('Marketing static export is missing out/index.html.');
}

rmSync(nestedDirectory, { force: true, recursive: true });
mkdirSync(nestedDirectory);

for (const entry of readdirSync(outputDirectory)) {
  if (entry === 'byok-grid') continue;
  cpSync(path.join(outputDirectory, entry), path.join(nestedDirectory, entry), {
    recursive: true,
  });
}
