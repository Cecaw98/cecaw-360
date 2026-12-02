import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';

// Le .env unique du monorepo est à la racine (Next ne lit que celui de l'application).
const rootEnv = resolve(import.meta.dirname, '../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  distDir: process.env.CECAW_NEXT_DIST_DIR ?? '.next',
  ...(process.env.CECAW_NEXT_DIST_DIR
    ? { typescript: { tsconfigPath: 'tsconfig.e2e.local.json' } }
    : {}),
  poweredByHeader: false,
  transpilePackages: ['@cecaw/shared', '@cecaw/ui'],
  env: {
    NEXT_PUBLIC_API_URL: process.env.PUBLIC_API_URL ?? 'http://localhost:4000',
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
