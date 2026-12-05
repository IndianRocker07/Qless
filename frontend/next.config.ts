import type { NextConfig } from 'next';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * The repo keeps a single .env at the root. Next only reads env files from
 * frontend/ (and @next/env caches its first load, so a second loadEnvConfig
 * call for the root is a no-op). Read the root file ourselves and inline the
 * public values. Real environment variables still win.
 */
function rootPublicEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const file of ['.env.local', '.env']) {
    const p = path.resolve(here, '..', file);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = /^\s*(NEXT_PUBLIC_[A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (!m) continue;
      const [, key, raw] = m as unknown as [string, string, string];
      if (key in out) continue;
      out[key] = raw.replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  for (const key of Object.keys(out)) {
    const fromProcess = process.env[key];
    if (fromProcess !== undefined && fromProcess !== '') out[key] = fromProcess;
  }
  return out;
}

const nextConfig: NextConfig = {
  output: 'export',
  // Lets a second dev server run side by side (Next locks the dist dir).
  distDir: process.env.NEXT_DIST_DIR || '.next',
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ['@qless/shared'],
  reactStrictMode: true,
  typescript: { ignoreBuildErrors: false },
  env: rootPublicEnv(),
};

export default nextConfig;
