import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The browser tests build into a folder of their own (scripts/e2e-server.mjs), so they can run beside `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // No development badge in the corner of the page: it sits on top of the notice about cookies (bottom left) and takes
  // the press meant for its button. Errors are still shown.
  devIndicators: false,
  // Loaded as they are, not bundled: ffmpeg-static finds its ffmpeg program next to its own files, which bundling
  // moves (without this every video upload fails), and the Content Credentials library is a compiled program.
  serverExternalPackages: ["ffmpeg-static", "@contentauth/c2pa-node"],
};

export default nextConfig;
