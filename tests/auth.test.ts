import { beforeEach, describe, expect, it } from "vitest";
import { DUMMY_HASH, hashPassword, isPasswordHash, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { issueSessionToken, readSessionToken } from "@/lib/auth/token";
import { adminUsersProblem, findAdminUser } from "@/lib/auth/users";

describe("passwords", () => {
  it("verifies the right password and rejects the wrong one", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(isPasswordHash(hash)).toBe(true);
    expect(hash).not.toContain("$");
    expect(await verifyPassword("correct horse battery staple", hash)).toBe(true);
    expect(await verifyPassword("correct horse battery stable", hash)).toBe(false);
  });

  it("never accepts the placeholder hash or a malformed one", async () => {
    expect(isPasswordHash(DUMMY_HASH)).toBe(true);
    expect(await verifyPassword("", DUMMY_HASH)).toBe(false);
    expect(await verifyPassword("anything", "not-a-hash")).toBe(false);
    expect(await verifyPassword("anything", "scrypt:30:8:1:AAAAAAAAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")).toBe(false);
  });

  it("asks for a reasonable length", () => {
    expect(passwordProblem("short")).not.toBeNull();
    expect(passwordProblem("aaaaaaaaaaaaaaaa")).not.toBeNull();
    expect(passwordProblem("a long enough passphrase")).toBeNull();
  });
});

describe("admin users and sessions", () => {
  let hash: string;

  beforeEach(async () => {
    hash ??= await hashPassword("a long enough passphrase");
    process.env.SESSION_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";
    process.env.ADMIN_USERS = JSON.stringify([{ email: "Owner@Example.test", name: "Owner", hash }]);
  });

  it("reads the user list and matches emails without regard to case", () => {
    expect(adminUsersProblem()).toBeNull();
    expect(findAdminUser("owner@example.test")?.name).toBe("Owner");
    expect(findAdminUser("someone@example.test")).toBeNull();
  });

  it("reports a missing or broken user list instead of letting anyone in", () => {
    process.env.ADMIN_USERS = "";
    expect(adminUsersProblem()).toMatch(/not set/);
    process.env.ADMIN_USERS = "{nope";
    expect(adminUsersProblem()).toMatch(/not valid JSON/);
    process.env.ADMIN_USERS = JSON.stringify([{ email: "a@example.test", name: "A", hash: "plain-text-password" }]);
    expect(adminUsersProblem()).toMatch(/not a list/);
    expect(findAdminUser("a@example.test")).toBeNull();
  });

  it("issues a token that reads back, and rejects a tampered one", async () => {
    const token = await issueSessionToken(findAdminUser("owner@example.test")!);
    expect(await readSessionToken(token)).toEqual({ email: "owner@example.test", name: "Owner" });
    expect(await readSessionToken(`${token.slice(0, -4)}AAAA`)).toBeNull();
    expect(await readSessionToken(undefined)).toBeNull();
    expect(await readSessionToken("")).toBeNull();
  });

  it("stops honouring a token when the secret is rotated, the password changes or the user is removed", async () => {
    const token = await issueSessionToken(findAdminUser("owner@example.test")!);

    process.env.SESSION_SECRET = "ffffffffffffffffffffffffffffffffffffffffffffffff";
    expect(await readSessionToken(token)).toBeNull();
    process.env.SESSION_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";
    expect(await readSessionToken(token)).not.toBeNull();

    const newHash = await hashPassword("a different passphrase entirely");
    process.env.ADMIN_USERS = JSON.stringify([{ email: "owner@example.test", name: "Owner", hash: newHash }]);
    expect(await readSessionToken(token)).toBeNull();

    process.env.ADMIN_USERS = JSON.stringify([{ email: "other@example.test", name: "Other", hash }]);
    expect(await readSessionToken(token)).toBeNull();
  });

  it("refuses to issue or read tokens without a long secret", async () => {
    const user = findAdminUser("owner@example.test")!;
    const token = await issueSessionToken(user);
    process.env.SESSION_SECRET = "too-short";
    await expect(issueSessionToken(user)).rejects.toThrow(/SESSION_SECRET/);
    expect(await readSessionToken(token)).toBeNull();
  });
});
