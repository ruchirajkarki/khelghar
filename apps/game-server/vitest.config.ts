import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Run the games' timers faster in tests.
    env: {
      RMCS_SPEED: "20",
      ANTAKSHARI_SPEED: "20",
      LB_SPEED: "20",
      BAGHCHAL_SPEED: "20",
      LC_SPEED: "20",
      // Quick play waits this long for strangers before bots fill in.
      LOBBY_QUICK_WAIT_MS: "600",
      // Fake LiveKit settings so voice tickets can be checked (no server needed).
      LIVEKIT_URL: "ws://localhost:7880",
      LIVEKIT_API_KEY: "devkey",
      LIVEKIT_API_SECRET: "devsecret-devsecret-devsecret-devsecret",
    },
    testTimeout: 30_000,
  },
});
