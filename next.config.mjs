/** @type {import('next').NextConfig} */
const nextConfig = {
  // Security headers on every route: the village cannot be
  // framed by another site, browsers must not guess content
  // types, and referrers stay on the origin that sent them.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};
export default nextConfig;
