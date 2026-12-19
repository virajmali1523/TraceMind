import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  distDir: process.env.NEXT_DIST_DIR || '.next',
  ...(process.env.NEXT_STANDALONE === 'true' ? { output: 'standalone' as const } : {}),
  transpilePackages: [
    '@tracemind/shared-config',
    '@tracemind/shared-types',
    '@tracemind/validation',
  ],
};

export default nextConfig;
