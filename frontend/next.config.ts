import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// The repo keeps a single .env at the root. Load it for the web app too.
loadEnvConfig(path.resolve(here, '..'));

const nextConfig: NextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ['@qless/shared'],
  reactStrictMode: true,
  typescript: { ignoreBuildErrors: false },
};

export default nextConfig;
