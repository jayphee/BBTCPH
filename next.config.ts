import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Photos and drawn signatures are sent with the form.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // Every page shows live, per-user payroll data, so pages render on each request.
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
