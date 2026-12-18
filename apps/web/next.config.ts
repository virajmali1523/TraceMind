import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    '@tracemind/shared-config',
    '@tracemind/shared-types',
    '@tracemind/validation',
  ],
};

export default nextConfig;
