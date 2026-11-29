/** Development: an embedded Postgres plus the Next.js dev server. Ctrl+C stops both. */
import { spawn } from "node:child_process";
import { startLocalEnvironment } from "./local.mts";

const local = await startLocalEnvironment();
console.log(`[local] database ready. ${local.signInHint}`);

const next = spawn("npx", ["next", "dev", "-H", "127.0.0.1", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, ...local.env, NEXT_TELEMETRY_DISABLED: "1" },
});

let stopping = false;
const stop = async (code = 0) => {
  if (stopping) return;
  stopping = true;
  next.kill("SIGTERM");
  await local.stop().catch(() => undefined);
  process.exit(code);
};
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
next.on("exit", (code) => void stop(code ?? 0));
