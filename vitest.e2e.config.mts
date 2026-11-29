import { defineConfig } from "vitest/config";

// Browser tests against a production build with its own throwaway database (tests/e2e/global-setup.ts).
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ["tests/e2e/*.test.ts"],
    globalSetup: ["tests/e2e/global-setup.ts"],
    testTimeout: 90_000,
    hookTimeout: 300_000,
    fileParallelism: false,
  },
});
