import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { sessionSecret } from "@/lib/secrets";
import { credentialVersion, findAdminUser, type AdminUser } from "@/lib/auth/users";

/**
 * The admin session: a signed, expiring token held in an HttpOnly cookie. There is no session table;
 * a token stops working when it expires, when the user's password changes, or when SESSION_SECRET is rotated.
 */

export const SESSION_HOURS = 12;
const ISSUER = "lawgistics-practice";
const AUDIENCE = "pipeline";

export interface Session {
  email: string;
  name: string;
}

export async function issueSessionToken(user: AdminUser): Promise<string> {
  const secret = sessionSecret();
  if (!secret) throw new Error("SESSION_SECRET is not set.");
  return new SignJWT({ name: user.name, cv: credentialVersion(user) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.email)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secret);
}

/** Returns the signed-in user, or null for anything missing, forged, expired or no longer entitled. */
export async function readSessionToken(token: string | undefined): Promise<Session | null> {
  const secret = sessionSecret();
  if (!secret || !token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { issuer: ISSUER, audience: AUDIENCE, algorithms: ["HS256"] });
    if (typeof payload.sub !== "string") return null;
    // The user must still be on the list, with the same password as when the token was issued.
    const user = findAdminUser(payload.sub);
    if (!user || payload.cv !== credentialVersion(user)) return null;
    return { email: user.email, name: user.name };
  } catch {
    return null;
  }
}
