import type { NextConfig } from "next";

const SERVER_URL = process.env.SERVER_URL ?? "http://localhost:3333";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${SERVER_URL}/:path*`,
      },
    ];
  },
};

export default nextConfig;
