import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Each Vercel deployment's own id (unset locally). A tab still running an
  // older version then reloads on its next move instead of calling code the
  // server no longer has (Vercel's Skew Protection needs the Pro plan).
  // VersionWatch uses the same id.
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID || undefined,
  // The same id, built into the browser code, for VersionWatch.
  env: { NEXT_PUBLIC_DEPLOYMENT_ID: process.env.VERCEL_DEPLOYMENT_ID ?? "" },
  cacheComponents: true,
  // The desktop app lives under /admin. A config redirect runs before
  // rendering, so "/" needs no page (a page that only redirects fails the
  // instant-navigation check). Temporary (307): the home page may change.
  // On console.assetnxg.app / console.localhost the home is the console.
  async redirects() {
    return [
      {
        source: "/",
        has: [{ type: "host", value: "console\\..*" }],
        destination: "/console",
        permanent: false,
      },
      { source: "/", destination: "/admin", permanent: false },
    ];
  },
  partialPrefetching: true,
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
