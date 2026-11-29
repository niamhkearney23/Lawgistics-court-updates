import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { NetlifyDB } from "@netlify/database-dev";
import { hashPassword } from "../../src/lib/auth/password";

/**
 * Browser tests run against a real production build, with its own in-memory database and its own
 * sign-in, on its own port and in its own build folder. Nothing here touches .data/ or a running dev server.
 */

const root = fileURLToPath(new URL("../..", import.meta.url));
const PORT = Number(process.env.E2E_PORT ?? 3471);

export const E2E = {
  baseUrl: `http://127.0.0.1:${PORT}`,
  email: "e2e-owner@example.test",
  name: "E2E Owner",
  password: "an end-to-end test passphrase",
};

async function waitUntilUp(url: string, server: ChildProcess): Promise<void> {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`The test server exited early with code ${server.exitCode}.`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error("The test server did not start within 90 seconds.");
}

export default async function setup() {
  const database = new NetlifyDB({ logger: () => undefined });
  const databaseUrl = await database.start();
  await database.applyMigrations(`${root}netlify/database/migrations`);

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    NEXT_DIST_DIR: ".next-e2e",
    DATABASE_URL: databaseUrl,
    NETLIFY_DB_URL: "",
    SITE_URL: E2E.baseUrl,
    SESSION_SECRET: "e2e-only-secret-e2e-only-secret-e2e-only-secret",
    ADMIN_USERS: JSON.stringify([{ email: E2E.email, name: E2E.name, hash: await hashPassword(E2E.password) }]),
    ENQUIRY_WEBHOOK_URL: "",
  };

  // Run Next directly rather than through npx, so that stopping the process really stops the server.
  const next = `${root}node_modules/next/dist/bin/next`;

  if (process.env.E2E_SKIP_BUILD !== "1") {
    const build = spawnSync(process.execPath, [next, "build"], { cwd: root, env, stdio: "inherit" });
    if (build.status !== 0) {
      await database.stop();
      throw new Error("next build failed, so the browser tests cannot run.");
    }
  }

  const server = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", String(PORT)], {
    cwd: root,
    env,
    stdio: ["ignore", "inherit", "inherit"],
    detached: true,
  });
  const stopServer = () => {
    try {
      // The server is the leader of its own process group, so this reaches any worker it started as well.
      if (server.pid) process.kill(-server.pid, "SIGTERM");
    } catch {
      server.kill("SIGTERM");
    }
  };
  try {
    await waitUntilUp(`${E2E.baseUrl}/`, server);
  } catch (error) {
    stopServer();
    await database.stop();
    throw error;
  }

  process.env.E2E_BASE_URL = E2E.baseUrl;
  process.env.E2E_DATABASE_URL = databaseUrl;

  return async () => {
    stopServer();
    await new Promise((resolve) => setTimeout(resolve, 500));
    await database.stop();
  };
}
