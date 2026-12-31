import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Both let proxy.ts see every request and its path as sent: no rewritten
  // data or RSC paths, and no trailing-slash redirect answered ahead of it.
  skipProxyUrlNormalize: true,
  skipTrailingSlashRedirect: true,
  // The optimizer fetches local images itself, without the sign-in token, so
  // proxy.ts would refuse it. Images are served as they are.
  images: { unoptimized: true },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    },
  ],
};

export default nextConfig;
