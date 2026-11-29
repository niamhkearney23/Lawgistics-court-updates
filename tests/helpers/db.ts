import { NetlifyDB } from "@netlify/database-dev";
import { fileURLToPath } from "node:url";

/**
 * A fresh in-memory Postgres with the real migrations applied, for one test file.
 * Sets DATABASE_URL so the app's own database module connects to it.
 */
export async function startTestDatabase(): Promise<{ url: string; stop: () => Promise<void>; reset: () => Promise<void> }> {
  const database = new NetlifyDB({ logger: () => undefined });
  const url = await database.start();
  await database.applyMigrations(fileURLToPath(new URL("../../netlify/database/migrations", import.meta.url)));
  delete process.env.NETLIFY_DB_URL;
  process.env.DATABASE_URL = url;
  return {
    url,
    reset: async () => {
      await database.exec("TRUNCATE drafts, revenue_entries, enquiry_events, enquiries, rate_limits RESTART IDENTITY CASCADE");
    },
    stop: async () => {
      const { closeDatabase } = await import("@/lib/db");
      await closeDatabase();
      await database.stop();
    },
  };
}
