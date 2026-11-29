import { defineConfig } from "vitest/config";

// Unit and database tests. Each test file that needs Postgres starts its own in-memory database
// (tests/helpers/db.ts), so nothing here touches real enquiry data.
export default defineConfig({
  resolve: { tsconfigPaths: true, alias: { "server-only": new URL("./tests/helpers/server-only.ts", import.meta.url).pathname } },
  test: { include: ["tests/*.test.ts"], testTimeout: 60_000, hookTimeout: 120_000, fileParallelism: false },
});
