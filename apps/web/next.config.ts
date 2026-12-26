import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server build for the Docker image (apps/web/Dockerfile).
  output: "standalone",
  // Trace files from the monorepo root so workspace packages are included.
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // The rules engine ships as TypeScript source from the monorepo.
  transpilePackages: [
    "@khelghar/platform",
    "@khelghar/khukuri-kingdoms",
    "@khelghar/first-contact",
    "@khelghar/yatra",
    "@khelghar/chariot-pull",
    "@khelghar/map-pin",
    "@khelghar/antakshari",
    "@khelghar/teahouse-trail",
    "@khelghar/wobblekin",
    "@khelghar/big-little",
    "@khelghar/dandi-biyo",
    "@khelghar/sandhook",
    "@khelghar/baghchal",
    "@khelghar/holi",
    "@khelghar/tub-war",
    "@khelghar/chiya",
    "@khelghar/chungi",
    "@khelghar/everest",
    "@khelghar/five-of-me",
    "@khelghar/lukamari",
    "@khelghar/draw-guess",
    "@khelghar/quiz",
    "@khelghar/party-line",
    "@khelghar/rmcs",
    "@khelghar/themes",
    "@khelghar/mask-dance",
    "@khelghar/tihar-lights",
    "@khelghar/foldlands",
    "@khelghar/word-puzzle",
    "@khelghar/lobby",
    "@khelghar/lakhe-chase",
    "@khelghar/swingback",
    "@khelghar/momo-shop",
    "@khelghar/high-pressure",
    "@khelghar/rafting",
    "@khelghar/loopwright",
    "@khelghar/pottery",
    "@khelghar/burrowbound",
    "@khelghar/mokshapat",
    "@khelghar/ludo",
    "@khelghar/safari",
    "@khelghar/skyherd",
    "@khelghar/slipaway",
    "@khelghar/nova-shift",
    "@khelghar/scrapheart",
    "@khelghar/echolight",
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
