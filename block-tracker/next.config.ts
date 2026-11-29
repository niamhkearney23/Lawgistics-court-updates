import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Fee agreement PDFs are uploaded through a server action (limit enforced again in the action: 5 MB).
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
