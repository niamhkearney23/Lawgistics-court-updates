import "server-only";
import { createHmac, randomBytes } from "node:crypto";

/**
 * SESSION_SECRET signs admin sessions and salts the hashes used for rate limiting.
 * It must be long and random; `npm run admin:user` prints one.
 */

const MIN_LENGTH = 32;
const processSalt = randomBytes(32);

export function sessionSecret(): Uint8Array | null {
  const value = process.env.SESSION_SECRET ?? "";
  if (value.length < MIN_LENGTH) return null;
  return new TextEncoder().encode(value);
}

/**
 * A stable, non-reversible stand-in for a value we should not store (an IP address, an email typed at sign-in).
 * Without SESSION_SECRET the salt is per-process, which still limits bursts but not across restarts.
 */
export function opaqueKey(purpose: string, value: string): string {
  const key = sessionSecret() ?? processSalt;
  return createHmac("sha256", key).update(`${purpose}\n${value}`).digest("base64url").slice(0, 32);
}
