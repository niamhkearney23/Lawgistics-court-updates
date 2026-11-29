import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Password hashing with scrypt from Node's standard library (no native add-ons to build or patch).
 * Stored form: scrypt:<log2 N>:<r>:<p>:<salt>:<hash>, with no "$" so it survives .env files untouched.
 */

const LOG_N = 15;
const R = 8;
const P = 1;
const KEY_LENGTH = 32;

function derive(password: string, salt: Buffer, logN: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, { N: 2 ** logN, r, p, maxmem: 256 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, LOG_N, R, P);
  return ["scrypt", LOG_N, R, P, salt.toString("base64url"), key.toString("base64url")].join(":");
}

export function isPasswordHash(value: string): boolean {
  return /^scrypt:\d{1,2}:\d{1,2}:\d{1,2}:[A-Za-z0-9_-]{16,}:[A-Za-z0-9_-]{32,}$/.test(value);
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!isPasswordHash(stored)) return false;
  const [, logN, r, p, salt, hash] = stored.split(":") as [string, string, string, string, string, string];
  const cost = Number(logN);
  if (cost < 14 || cost > 18 || Number(r) !== 8 || Number(p) < 1 || Number(p) > 4) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = await derive(password, Buffer.from(salt, "base64url"), cost, Number(r), Number(p));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Used when the email is unknown, so a wrong email takes as long to reject as a wrong password. */
export const DUMMY_HASH = "scrypt:15:8:1:AAAAAAAAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

/** Twelve characters with a mix is the floor; a passphrase of several words is better. */
export function passwordProblem(password: string): string | null {
  if (password.length < 12) return "Use at least 12 characters.";
  if (password.length > 200) return "Use at most 200 characters.";
  if (/^(.)\1+$/.test(password)) return "Do not repeat a single character.";
  return null;
}
