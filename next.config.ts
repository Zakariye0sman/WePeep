import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The browser tests build into a folder of their own (scripts/e2e-server.mjs), so they can run beside `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
