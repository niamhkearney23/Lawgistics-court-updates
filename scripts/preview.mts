/**
 * A production build served on your own machine, with the same embedded database as `npm run dev`.
 * Use it to look at the site exactly as visitors will get it before deploying.
 */
import { spawn, spawnSync } from "node:child_process";
import { startLocalEnvironment } from "./local.mts";

const port = process.env.PORT ?? "3000";
const local = await startLocalEnvironment();
const env = { ...process.env, ...local.env, NEXT_TELEMETRY_DISABLED: "1" };

const build = spawnSync("npx", ["next", "build"], { stdio: "inherit", env });
if (build.status !== 0) {
  await local.stop();
  process.exit(build.status ?? 1);
}

console.log(`\n[local] ${local.signInHint}`);
console.log(`[local] open http://127.0.0.1:${port}\n`);
const server = spawn("npx", ["next", "start", "-H", "127.0.0.1", "-p", port], { stdio: "inherit", env });

let stopping = false;
const stop = async (code = 0) => {
  if (stopping) return;
  stopping = true;
  server.kill("SIGTERM");
  await local.stop().catch(() => undefined);
  process.exit(code);
};
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
server.on("exit", (code) => void stop(code ?? 0));
