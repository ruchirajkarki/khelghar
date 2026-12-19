import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Run the game's timers 20x faster in tests.
    env: { RMCS_SPEED: "20" },
    testTimeout: 30_000,
  },
});
