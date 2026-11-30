import type { NextConfig } from "next";

// Security headers (DESIGN 6.1, security review S-15).
// Cache Components stays off so `dynamic = "force-dynamic"` keeps working (DESIGN 6.1).
const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
