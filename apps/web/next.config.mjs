/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  // a folder that runs without node_modules. only the docker image wants one.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  poweredByHeader: false,
  // the few pictures are in the size they are shown in, so the endpoint that resizes stays off.
  images: { unoptimized: true },
  transpilePackages: ['@workra/shared'],
  // next dev would write an AGENTS.md into the project, for either of these.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    // the content security policy needs a fresh nonce per request, see proxy.ts.
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        ],
      },
      { source: '/r/:token', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
    ];
  },
  async redirects() {
    // where these pages used to live.
    return [
      { source: '/dashboard', destination: '/today', permanent: false },
      { source: '/reports', destination: '/rooms', permanent: false },
    ];
  },
};
