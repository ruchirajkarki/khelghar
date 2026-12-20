// Shared StrykerJS (mutation testing) config for the rule packages in packages/*.
// Stryker makes small changes ("mutants") to a package's source and checks that its tests fail.
// A mutant that survives means a change to the rules that no test notices.
//
// Run one package:  pnpm --filter @khelghar/<game> mutate
// Run them all:     pnpm mutate   (slow: one package after another)
// Reports go to packages/<game>/reports/mutation/ (ignored by git).
// Never run this inside the shared folder /mnt/project-files (see AGENTS.md).
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  // pnpm keeps plugins out of core's own folder, so point at them directly.
  plugins: [
    require.resolve("@stryker-mutator/vitest-runner"),
    require.resolve("@stryker-mutator/typescript-checker"),
  ],
  packageManager: "pnpm",
  testRunner: "vitest",
  // Longer test timeout while mutating; normal `pnpm test` runs are unchanged.
  vitest: { configFile: fileURLToPath(new URL("./vitest.stryker.config.mjs", import.meta.url)) },
  coverageAnalysis: "perTest",
  // Drop mutants that don't type-check, so only real rule changes count.
  checkers: ["typescript"],
  tsconfigFile: "tsconfig.json",
  typescriptChecker: { prioritizePerformanceOverAccuracy: true },
  mutate: ["src/**/*.ts", "!src/**/*.test.ts", "!src/**/*.spec.ts"],
  // Constant data (word lists, species, questions) is only read at load time; skip it.
  ignoreStatic: true,
  reporters: ["clear-text", "progress", "html", "json"],
  htmlReporter: { fileName: "reports/mutation/index.html" },
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  tempDirName: ".stryker-tmp",
  cleanTempDir: "always",
  thresholds: { high: 80, low: 60, break: null },
  timeoutMS: 10000,
};
