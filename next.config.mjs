/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // La preview gira su un host proxato (*.e2b.app): senza questa allowlist
  // Next blocca le richieste cross-origin verso le risorse /_next/*.
  allowedDevOrigins: ['*.e2b.app', '*.arena.ai'],
};

export default nextConfig;
