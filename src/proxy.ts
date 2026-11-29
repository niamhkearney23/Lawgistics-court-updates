import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Runs before every /admin request. It does two small things:
 *
 *  1. Sends a visitor with no session cookie straight to the sign-in page. This is a convenience only.
 *     The real check (signature, expiry, the user still being on the list) happens in requireSession(),
 *     which every admin page, action and download calls for itself.
 *  2. In production, gives the pipeline a strict Content-Security-Policy with a per-request nonce, because
 *     these pages display text written by strangers.
 */

const SESSION_COOKIES = ["__Host-lg_session", "lg_session"];
const SIGN_IN_PATH = "/admin/sign-in";
const DOWNLOAD_PATHS = ["/admin/export/enquiries", "/admin/export/revenue"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSessionCookie = SESSION_COOKIES.some((name) => request.cookies.has(name));

  if (!hasSessionCookie && pathname !== SIGN_IN_PATH) {
    // A file download must fail as a failure. Redirecting it would save the sign-in page under a .csv name.
    if (DOWNLOAD_PATHS.includes(pathname)) {
      return new NextResponse("Sign in to the pipeline first.", { status: 401, headers: { "cache-control": "private, no-store" } });
    }
    return NextResponse.redirect(new URL(SIGN_IN_PATH, request.url));
  }

  if (process.env.NODE_ENV !== "production") return NextResponse.next();

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/admin/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
