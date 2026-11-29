/**
 * Shared by `npm run dev` and `npm run preview`: an embedded Postgres that lives in .data/, the real
 * migrations applied to it, and a sign-in for your own machine created on first run.
 *
 * Nothing here is used in production. On Netlify the database is Netlify Database and the sign-in comes
 * from the ADMIN_USERS and SESSION_SECRET environment variables.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NetlifyDB } from "@netlify/database-dev";
import { hashPassword } from "../src/lib/auth/password.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const envFile = `${root}.env.local`;
const dataDirectory = `${root}.data/postgres`;
const migrationsDirectory = `${root}netlify/database/migrations`;

export const LOCAL_ADMIN_EMAIL = "owner@localhost.test";

function readEnvFile(): Map<string, string> {
  const values = new Map<string, string>();
  if (!existsSync(envFile)) return values;
  for (const raw of readFileSync(envFile, "utf8").split("\n")) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(raw.trim());
    if (match) values.set(match[1]!, match[2]!.replace(/^'(.*)'$/, "$1"));
  }
  return values;
}

/** Makes sure this machine has a session secret and one local sign-in, creating them once in .env.local. */
async function ensureLocalSignIn(): Promise<{ env: Record<string, string>; createdPassword: string | null }> {
  const existing = readEnvFile();
  let createdPassword: string | null = null;
  const additions: string[] = [];

  let secret = process.env.SESSION_SECRET ?? existing.get("SESSION_SECRET") ?? "";
  if (secret.length < 32) {
    secret = randomBytes(48).toString("base64url");
    additions.push(`SESSION_SECRET=${secret}`);
  }

  let users = process.env.ADMIN_USERS ?? existing.get("ADMIN_USERS") ?? "";
  if (users.trim() === "") {
    createdPassword = randomBytes(15).toString("base64url");
    users = JSON.stringify([{ email: LOCAL_ADMIN_EMAIL, name: "Local preview", hash: await hashPassword(createdPassword) }]);
    additions.push(`ADMIN_USERS='${users}'`);
    additions.push(`# Local preview sign-in: ${LOCAL_ADMIN_EMAIL} / ${createdPassword}`);
  }

  if (additions.length > 0) {
    const header = existsSync(envFile) ? "" : "# Created by `npm run dev`. For this machine only; never commit or copy to production.\n";
    writeFileSync(envFile, `${existsSync(envFile) ? readFileSync(envFile, "utf8").replace(/\n*$/, "\n") : ""}${header}${additions.join("\n")}\n`, { mode: 0o600 });
  }
  return { env: { SESSION_SECRET: secret, ADMIN_USERS: users }, createdPassword };
}

function rememberedLocalPassword(): string | null {
  if (!existsSync(envFile)) return null;
  const match = /^# Local preview sign-in: \S+ \/ (\S+)$/m.exec(readFileSync(envFile, "utf8"));
  return match ? match[1]! : null;
}

export interface LocalEnvironment {
  env: Record<string, string>;
  stop: () => Promise<void>;
  signInHint: string;
}

/** Starts the embedded database (unless DATABASE_URL already points somewhere) and returns what the app needs. */
export async function startLocalEnvironment(options: { inMemory?: boolean } = {}): Promise<LocalEnvironment> {
  const signIn = await ensureLocalSignIn();
  const password = signIn.createdPassword ?? rememberedLocalPassword();
  const signInHint = password
    ? `Pipeline sign-in for this machine: ${LOCAL_ADMIN_EMAIL} / ${password}`
    : "Pipeline sign-in: the account(s) in ADMIN_USERS in .env.local";

  if (process.env.DATABASE_URL || process.env.NETLIFY_DB_URL) {
    return { env: signIn.env, stop: async () => undefined, signInHint };
  }

  if (!options.inMemory) mkdirSync(dataDirectory, { recursive: true });
  const database = new NetlifyDB({ directory: options.inMemory ? undefined : dataDirectory, logger: () => undefined });
  const url = await database.start();
  const applied = await database.applyMigrations(migrationsDirectory);
  if (applied.length > 0) console.log(`[local] applied migration(s): ${applied.join(", ")}`);
  return { env: { ...signIn.env, DATABASE_URL: url }, stop: () => database.stop(), signInHint };
}
