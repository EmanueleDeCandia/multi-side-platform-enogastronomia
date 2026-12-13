/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Non dichiarare lo stack applicativo nelle risposte.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // I QR contengono token nel path: evitare che finiscano nel Referer
          // verso host terzi (embed, analytics, immagini esterne).
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-DNS-Prefetch-Control', value: 'off' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
  // La preview gira su un host proxato (*.e2b.app): senza questa allowlist
  // Next blocca le richieste cross-origin verso le risorse /_next/*.
  allowedDevOrigins: ['*.e2b.app', '*.arena.ai'],
};

export default nextConfig;
