import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Dockerfile asks for a folder with only what the server needs. `pnpm start` can't use that.
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
  cacheComponents: true,
  partialPrefetching: true,
  // Uploads allow up to 15 MB. The limit here is higher so our own message is the one shown.
  experimental: { serverActions: { bodySizeLimit: "17mb" } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
