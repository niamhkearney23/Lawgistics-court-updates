/**
 * Applies the SQL migrations to a Postgres you run yourself (DATABASE_URL).
 *
 * You do NOT need this on Netlify Database: Netlify applies netlify/database/migrations on every deploy.
 * It is here so the pipeline can live on any Postgres if you ever move host.
 */
import { fileURLToPath } from "node:url";
import { applyMigrations, type SQLExecutor } from "@netlify/database-dev";
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL to the Postgres you want to migrate.");
  process.exit(1);
}
if (process.env.NETLIFY_DB_URL) {
  console.error("NETLIFY_DB_URL is set: Netlify Database applies migrations itself on deploy. Nothing done.");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url, max: 1 });
const client = await pool.connect();

const executor: SQLExecutor = {
  exec: (sql) => client.query(sql),
  query: async <T,>(sql: string, params?: unknown[]) => ({ rows: (await client.query(sql, params)).rows as T[] }),
  transaction: async (fn) => {
    await client.query("BEGIN");
    try {
      const result = await fn(executor);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  },
};

try {
  const applied = await applyMigrations(executor, fileURLToPath(new URL("../netlify/database/migrations", import.meta.url)));
  console.log(applied.length > 0 ? `Applied: ${applied.join(", ")}` : "Already up to date.");
} finally {
  client.release();
  await pool.end();
}
