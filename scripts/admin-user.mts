/**
 * Creates the values that let someone sign in to the pipeline.
 *
 *   npm run admin:user
 *
 * It asks for a name, an email and a password, then prints the ADMIN_USERS value (and a SESSION_SECRET if
 * you need one) to paste into Netlify: Project configuration > Environment variables. The password itself
 * is never stored or printed: only its scrypt hash.
 *
 * To add a second person, run it again and paste your current ADMIN_USERS value when asked.
 */
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { hashPassword, isPasswordHash, passwordProblem } from "../src/lib/auth/password.ts";

interface Entry {
  email: string;
  name: string;
  hash: string;
}

async function ask(question: string): Promise<string> {
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    return (await prompt.question(question)).trim();
  } finally {
    prompt.close();
  }
}

/** Reads a line without echoing it, when the terminal allows. */
async function askHidden(question: string): Promise<string> {
  if (!stdin.isTTY) return ask(question);
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((resolve) => {
    let value = "";
    const onData = (chunk: string) => {
      for (const character of chunk) {
        if (character === "\r" || character === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          resolve(value);
          return;
        }
        if (character === String.fromCharCode(3)) process.exit(130);
        if (character === String.fromCharCode(127) || character === "\b") value = value.slice(0, -1);
        else value += character;
      }
    };
    stdin.on("data", onData);
  });
}

const name = await ask("Name shown on notes (e.g. Aisha Rahman): ");
const email = (await ask("Email used to sign in: ")).toLowerCase();
if (name.length < 1 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("A name and a valid email are both needed.");
  process.exit(1);
}

const password = await askHidden("Password (12+ characters; a few unrelated words works well): ");
const problem = passwordProblem(password);
if (problem) {
  console.error(problem);
  process.exit(1);
}
if ((await askHidden("Type it again: ")) !== password) {
  console.error("The two passwords did not match.");
  process.exit(1);
}

const current = await ask("Paste your current ADMIN_USERS value to add to it, or press Enter to start a new list: ");
let entries: Entry[] = [];
if (current) {
  try {
    const parsed: unknown = JSON.parse(current.replace(/^'(.*)'$/, "$1"));
    if (!Array.isArray(parsed)) throw new Error("not a list");
    entries = parsed.filter(
      (item): item is Entry =>
        typeof item === "object" && item !== null && typeof item.email === "string" && typeof item.name === "string" && isPasswordHash(String(item.hash)),
    );
  } catch {
    console.error("That did not look like an ADMIN_USERS value. Nothing was changed.");
    process.exit(1);
  }
}

entries = [...entries.filter((entry) => entry.email.toLowerCase() !== email), { email, name, hash: await hashPassword(password) }];

console.log("\nSet these in Netlify (Project configuration > Environment variables), scoped to Functions and Builds,");
console.log("then redeploy. Treat both as secrets.\n");
console.log(`ADMIN_USERS=${JSON.stringify(entries)}\n`);
console.log("Only if SESSION_SECRET is not set yet (changing it signs everyone out):\n");
console.log(`SESSION_SECRET=${randomBytes(48).toString("base64url")}\n`);
