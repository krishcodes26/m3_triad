/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  async redirects() {
    return [
      // Analytics and Profile were merged into the Character sheet.
      { source: '/analytics', destination: '/character', permanent: true },
      { source: '/profile', destination: '/character', permanent: true },
    ];
  },
};

module.exports = nextConfig;
