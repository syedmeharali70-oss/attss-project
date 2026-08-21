// next.config.ts ya next.config.mjs
// import type { NextConfig } from "next";

// const nextConfig: NextConfig = {
//   // ... aapki pehle se majood baki config agar koi hai
  
//   async headers() {
//     return [
//       {
//         // ⚠️ Yeh sab se simple aur valid wildcard hai Next.js ke liye
//         source: '/:path*', 
//         headers: [
//           {
//             key: 'Cache-Control',
//             value: 'no-store, no-cache, must-revalidate, proxy-revalidate',
//           },
//         ],
//       },
//     ];
//   },
// };

// export default nextConfig;



import type { NextConfig } from 'next';

/**
 * next.config.ts
 *
 * Security headers are set here rather than in proxy.ts (formerly
 * middleware.ts) because:
 *   - headers() applies to ALL responses (pages, API routes, static assets)
 *   - Declarative — one place to audit all security headers
 *   - No risk of missing a return path in middleware
 *
 * Headers applied:
 *   X-Content-Type-Options  — prevents MIME-type sniffing attacks
 *   X-Frame-Options         — prevents clickjacking via iframes
 *   Referrer-Policy         — limits referrer information sent cross-origin
 *   X-XSS-Protection        — disables legacy browser XSS filter (CSP is better)
 *   Permissions-Policy      — disables browser features AUTTSS does not use
 *
 * NOT included:
 *   Content-Security-Policy — requires auditing every inline script/style source
 *                             in Next.js; high risk of breaking the app.
 *                             Add when a full CSP audit is done.
 *   Strict-Transport-Security — requires HTTPS; breaks localhost dev.
 *                               Add in a production-specific config.
 */

const SECURITY_HEADERS = [
  {
    // Prevents browsers from interpreting files as a different MIME type.
    key:   'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    // Prevents the page from being embedded in an iframe (clickjacking).
    key:   'X-Frame-Options',
    value: 'DENY',
  },
  {
    // Sends full URL only for same-origin requests; only origin for cross-origin.
    key:   'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },
  {
    // Disables the legacy browser XSS filter — modern browsers use CSP instead.
    // A value of '0' is safer than '1; mode=block' which can be exploited.
    key:   'X-XSS-Protection',
    value: '0',
  },
  {
    // Disables browser APIs that AUTTSS has no use for.
    key:   'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=()',
  },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        // Apply security headers to every route.
        source: '/(.*)',
        headers: SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;