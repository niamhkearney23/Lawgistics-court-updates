import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_HOURS, issueSessionToken, readSessionToken, type Session } from "@/lib/auth/token";
import type { AdminUser } from "@/lib/auth/users";

/**
 * The session cookie, and the one function every protected page, action and download must call.
 *
 * Over HTTPS the cookie is "__Host-lg_session": Secure, HttpOnly, host-only. Over plain HTTP it is only ever
 * issued to a loopback address (a preview on your own machine); anywhere else, sign-in is refused.
 */

const SECURE_COOKIE = "__Host-lg_session";
const LOCAL_COOKIE = "lg_session";
export const SIGN_IN_PATH = "/admin/sign-in";

export type Transport = "https" | "local-http" | "insecure";

export async function requestTransport(): Promise<Transport> {
  const incoming = await headers();
  const forwarded = incoming.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwarded === "https") return "https";
  const host = (incoming.get("x-forwarded-host") ?? incoming.get("host") ?? "").split(",")[0]?.trim() ?? "";
  const hostname = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
  if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]") return "local-http";
  // Some hosts do not pass the forwarded protocol through. If the operator has declared an https address
  // for this deployment and nothing says the request came over plain HTTP, treat it as the HTTPS site it is.
  const declared = process.env.SITE_URL ?? process.env.URL ?? "";
  if (forwarded === undefined && declared.startsWith("https://")) return "https";
  return "insecure";
}

/** The signed-in user for this request, or null. Looked up once per render. */
export const getSession = cache(async (): Promise<Session | null> => {
  const transport = await requestTransport();
  if (transport === "insecure") return null;
  const store = await cookies();
  return readSessionToken(store.get(transport === "https" ? SECURE_COOKIE : LOCAL_COOKIE)?.value);
});

/**
 * Call at the top of every admin page, server action and route handler. Redirects to sign-in when there is
 * no valid session, so code after it can rely on a real, current user.
 */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect(SIGN_IN_PATH);
  return session;
}

export async function startSession(user: AdminUser): Promise<void> {
  const transport = await requestTransport();
  if (transport === "insecure") throw new Error("Refusing to issue a session over plain HTTP.");
  const token = await issueSessionToken(user);
  const store = await cookies();
  store.set(transport === "https" ? SECURE_COOKIE : LOCAL_COOKIE, token, {
    httpOnly: true,
    secure: transport === "https",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 60 * 60,
  });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  // A "__Host-" cookie can only be replaced by one that is also Secure, so expire each with its own attributes.
  store.set(SECURE_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
  store.set(LOCAL_COOKIE, "", { httpOnly: true, secure: false, sameSite: "lax", path: "/", maxAge: 0 });
}

/** A stand-in for the caller's network address, for rate limiting. Never stored in the clear. */
export async function clientAddress(): Promise<string> {
  const incoming = await headers();
  return (
    incoming.get("x-nf-client-connection-ip") ??
    incoming.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    incoming.get("x-real-ip") ??
    "unknown"
  );
}
