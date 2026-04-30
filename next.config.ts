import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/workers/:id",
        destination: "/dashboard/workers/:id",
      },
    ];
  },
};

export default nextConfig;
