import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Both let proxy.ts see every request and its path as sent: no rewritten
  // data or RSC paths, and no trailing-slash redirect answered ahead of it.
  skipProxyUrlNormalize: true,
  skipTrailingSlashRedirect: true,
  // The optimizer fetches local images itself, without the sign-in token, so
  // proxy.ts would refuse it. Images are served as they are.
  images: { unoptimized: true },
};

export default nextConfig;
