import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server build for the Docker image (apps/web/Dockerfile).
  output: "standalone",
  // Trace files from the monorepo root so workspace packages are included.
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // The rules engine ships as TypeScript source from the monorepo.
  transpilePackages: ["@khelghar/gadhi", "@khelghar/yatra", "@khelghar/chariot-pull", "@khelghar/map-pin", "@khelghar/antakshari", "@khelghar/teahouse-trail", "@khelghar/dandi-biyo", "@khelghar/baghchal", "@khelghar/holi", "@khelghar/chiya", "@khelghar/chungi", "@khelghar/everest", "@khelghar/lukamari", "@khelghar/draw-guess", "@khelghar/quiz", "@khelghar/rmcs", "@khelghar/themes", "@khelghar/mask-dance", "@khelghar/tihar-lights", "@khelghar/word-puzzle", "@khelghar/lobby", "@khelghar/lakhe-chase", "@khelghar/momo-shop", "@khelghar/rafting", "@khelghar/pottery", "@khelghar/mokshapat", "@khelghar/safari"],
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
