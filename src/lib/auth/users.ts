import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { isPasswordHash } from "@/lib/auth/password";

/**
 * The people allowed into the pipeline, read from the ADMIN_USERS environment variable:
 *   [{"email":"you@firm.my","name":"Your Name","hash":"scrypt:..."}]
 * Generate an entry with `npm run admin:user`. Nothing about them is stored in the database.
 */

const userSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  name: z.string().trim().min(1).max(80),
  hash: z.string().refine(isPasswordHash, "not a password hash from `npm run admin:user`"),
});

export type AdminUser = z.infer<typeof userSchema>;

let cached: { raw: string; users: AdminUser[]; problem: string | null } | null = null;

function load(): { users: AdminUser[]; problem: string | null } {
  const raw = process.env.ADMIN_USERS ?? "";
  if (cached && cached.raw === raw) return cached;
  let users: AdminUser[] = [];
  let problem: string | null = null;
  if (raw.trim() === "") {
    problem = "ADMIN_USERS is not set.";
  } else {
    try {
      const parsed = z.array(userSchema).min(1).safeParse(JSON.parse(raw));
      if (parsed.success) users = parsed.data;
      else problem = "ADMIN_USERS is set but is not a list of {email, name, hash} entries.";
    } catch {
      problem = "ADMIN_USERS is set but is not valid JSON.";
    }
  }
  cached = { raw, users, problem };
  return cached;
}

export function adminUsersProblem(): string | null {
  return load().problem;
}

export function findAdminUser(email: string): AdminUser | null {
  const wanted = email.trim().toLowerCase();
  return load().users.find((user) => user.email === wanted) ?? null;
}

/** Changes whenever the user's password hash changes, which signs every existing session out. */
export function credentialVersion(user: AdminUser): string {
  return createHash("sha256").update(user.hash).digest("base64url").slice(0, 16);
}
