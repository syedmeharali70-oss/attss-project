// next.config.ts ya next.config.mjs
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ... aapki pehle se majood baki config agar koi hai
  
  async headers() {
    return [
      {
        // ⚠️ Yeh sab se simple aur valid wildcard hai Next.js ke liye
        source: '/:path*', 
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate, proxy-revalidate',
          },
        ],
      },
    ];
  },
};

export default nextConfig;