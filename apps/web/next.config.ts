import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server build for the Docker image (apps/web/Dockerfile).
  output: "standalone",
  // Trace files from the monorepo root so workspace packages are included.
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // The rules engine ships as TypeScript source from the monorepo.
  transpilePackages: [
    "@roila/khukuri-kingdoms",
    "@roila/yatra",
    "@roila/chariot-pull",
    "@roila/map-pin",
    "@roila/antakshari",
    "@roila/teahouse-trail",
    "@roila/dandi-biyo",
    "@roila/baghchal",
    "@roila/holi",
    "@roila/chiya",
    "@roila/chungi",
    "@roila/everest",
    "@roila/lukamari",
    "@roila/draw-guess",
    "@roila/quiz",
    "@roila/rmcs",
    "@roila/themes",
    "@roila/mask-dance",
    "@roila/tihar-lights",
    "@roila/word-puzzle",
    "@roila/lobby",
    "@roila/lakhe-chase",
    "@roila/momo-shop",
    "@roila/rafting",
    "@roila/pottery",
    "@roila/mokshapat",
    "@roila/ludo",
    "@roila/safari",
  ],
  // The strategy game was first built as Gadhi; keep its old address working.
  async redirects() {
    return [{ source: "/gadhi", destination: "/khukuri-kingdoms", permanent: false }];
  },
  cacheComponents: true,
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
