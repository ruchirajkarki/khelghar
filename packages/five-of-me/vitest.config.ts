import { defineConfig } from "vitest/config";

// These tests play whole rooms and search every plan, which takes a while on a slow machine.
export default defineConfig({ test: { testTimeout: 60_000 } });
