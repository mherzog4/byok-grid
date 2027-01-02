import type { NextConfig } from 'next';
import { existsSync } from 'node:fs';
import path from 'node:path';

const repositoryRoot = path.join(__dirname, '../..');
const buildRoot = existsSync(path.join(repositoryRoot, 'package.json'))
  ? repositoryRoot
  : __dirname;

const nextConfig: NextConfig = {
  basePath: '/byok-table',
  output: 'export',
  outputFileTracingRoot: buildRoot,
  poweredByHeader: false,
  turbopack: {
    root: buildRoot,
  },
};

export default nextConfig;
