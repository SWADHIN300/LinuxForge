import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Hosted builds never include a route to the engine, even with old deployment settings.
const practice = process.env.VERCEL === '1' || process.env.LINUXFORGE_PRACTICE === '1';
const apiOrigin = 'http://127.0.0.1:3001';

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_PRACTICE: String(practice) },
  turbopack: {
    root: __dirname,
  },
  async redirects() {
    return [{ source: '/login', destination: '/', permanent: false }];
  },
  async rewrites() {
    if (practice) return [];
    return [
      { source: '/exports/:path*', destination: `${apiOrigin}/exports/:path*` },
      {
        source: '/api/:path*',
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
