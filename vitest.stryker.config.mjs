// Vitest settings used only during mutation testing (see stryker.config.mjs).
// Instrumented code runs several times slower, so long simulation tests
// (a whole bot game of carrom, say) get more time than the 5 s default.
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: process.cwd(),
  test: { testTimeout: 60_000 },
});
