import { defineConfig } from "vitest/config";

/** Whole flights are flown here, which takes a while on a busy machine. */
export default defineConfig({ test: { testTimeout: 60_000 } });
