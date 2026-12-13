import type { NextConfig } from 'next';

const config: NextConfig = {
  // The domain package is consumed as TypeScript source.
  transpilePackages: ['@spendcircle/domain'],
};
export default config;
