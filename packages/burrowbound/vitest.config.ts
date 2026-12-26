import { defineConfig } from "vitest/config";

// Whole chapters are driven here, sometimes on a busy machine.
export default defineConfig({ test: { testTimeout: 60_000 } });
