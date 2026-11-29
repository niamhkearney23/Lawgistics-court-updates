import "server-only";
import { getDatabase, type DatabaseConnection } from "@netlify/database";

/**
 * One Postgres connection for the whole app.
 *
 * On Netlify the connection string arrives as NETLIFY_DB_URL (Netlify Database). Anywhere else, set
 * DATABASE_URL to any Postgres. Locally, `npm run dev` starts an embedded Postgres and sets it for you.
 */

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("No database is configured: set NETLIFY_DB_URL (Netlify Database) or DATABASE_URL.");
    this.name = "DatabaseNotConfiguredError";
  }
}

const holder = globalThis as typeof globalThis & { __lgDatabase?: DatabaseConnection };

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.NETLIFY_DB_URL || process.env.DATABASE_URL);
}

function connect(): DatabaseConnection {
  if (holder.__lgDatabase) return holder.__lgDatabase;
  if (!isDatabaseConfigured()) throw new DatabaseNotConfiguredError();
  const override = process.env.NETLIFY_DB_URL ? undefined : process.env.DATABASE_URL;
  const connection = getDatabase(override ? { connectionString: override } : {});
  if (connection.driver === "server") {
    // An idle connection dropped by the server must not take the process down with it.
    connection.pool.on("error", (error) => console.error("[db] idle connection error:", error.message));
  }
  holder.__lgDatabase = connection;
  return connection;
}

/**
 * Runs one parameterised statement. `text` must always be a string written in this codebase; every value
 * that comes from a person goes in `params`, never into the SQL text.
 */
export async function query<Row extends Record<string, unknown>>(text: string, params: unknown[] = []): Promise<Row[]> {
  return (await connect().sql.unsafe(text, params)) as Row[];
}

/** Postgres error code, e.g. "23505" for a unique violation, when the driver reports one. */
export function pgErrorCode(error: unknown): string | null {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

/** For tests and scripts: drop the cached connection so the next query reconnects. */
export async function closeDatabase(): Promise<void> {
  const connection = holder.__lgDatabase;
  holder.__lgDatabase = undefined;
  if (connection) await connection.pool.end();
}
