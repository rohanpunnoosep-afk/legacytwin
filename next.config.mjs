export default {
  devIndicators: false,
  serverExternalPackages: [
    '@modelcontextprotocol/sdk',
    'zod',
    '@vercel/board',
    '@factory/droid-sdk',
    'csv-parse',
    'playwright-core',
  ],
  outputFileTracingRoot: process.cwd(),
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ]
  },
}
