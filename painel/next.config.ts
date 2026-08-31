import type { NextConfig } from "next";

const SERVER_URL = process.env.SERVER_URL ?? "http://localhost:3333";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/auth/:path*",
        destination: `${SERVER_URL}/auth/:path*`,
      },
      {
        source: "/api/painel/:path*",
        destination: `${SERVER_URL}/painel/:path*`,
      },
    ];
  },
};

export default nextConfig;
