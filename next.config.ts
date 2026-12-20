import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dashboard is private and every page shows live data, so pages are
  // rendered per request rather than cached.
  serverExternalPackages: ["better-sqlite3"],
  devIndicators: false,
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
