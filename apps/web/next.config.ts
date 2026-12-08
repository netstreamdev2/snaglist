import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Windows workaround (2026-12-07): when this PC can't start Turbopack's helper
  // processes (0xc0000142, every page 500 on globals.css), run loaders in worker
  // threads inside the dev server instead: SNAGLIST_WORKER_THREADS=1 npm run dev.
  // "force", because Node 24.13.1+ would otherwise fall back to the processes.
  ...(process.env.SNAGLIST_WORKER_THREADS === "1" ? { experimental: { turbopackPluginRuntimeStrategy: "forceWorkerThreads" as const } } : {}),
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
