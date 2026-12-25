import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as setupTotpRoute } from "@/app/api/auth/2fa/setup/route";
import { POST as verifyTotpRoute } from "@/app/api/auth/2fa/verify/route";
import { POST as acceptInviteRoute } from "@/app/api/auth/invite/route";
import { POST as loginCode } from "@/app/api/auth/login-code/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as magic, POST as magicExchange } from "@/app/api/auth/magic/route";
import { POST as recoveryCode } from "@/app/api/auth/recovery-code/route";
import { POST as verifyCode } from "@/app/api/auth/verify-code/route";
import { db } from "@/db/index";
import { sessions, users } from "@/db/schema/identity";
import { invites, memberships } from "@/db/schema/workspaces";
import { sha256Hex } from "@/lib/auth/crypto";
import { env } from "@/lib/env";
import { setNow } from "@/lib/time";
import { createActiveUser, insertInvite, insertLoginCode, insertRecoveryCode, insertSession, randomEmail, resetAuthDb } from "./helpers";

const state = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  setCalls: [] as { name: string; value: string; options: Record<string, unknown> }[],
  emails: [] as unknown[][],
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => {
      state.jar.set(name, value);
      state.setCalls.push({ name, value, options });
    },
    delete: (name: string) => state.jar.delete(name),
  }),
}));

vi.mock("@/lib/email", () => ({
  sendLoginCodeEmail: (...args: unknown[]) => {
    state.emails.push(args);
    return Promise.resolve();
  },
  sendInviteEmail: () => Promise.resolve(),
  sendTestEmail: () => Promise.resolve(),
}));

function request(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${env.APP_URL}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: env.APP_URL, ...headers },
    body: JSON.stringify(body),
  });
}

function codeFromEmail(): string {
  const input = state.emails.at(-1)?.[1];
  return typeof input === "string" ? input : (input as { code: string }).code;
}

describe("auth route handlers", () => {
  let base: Date;

  beforeEach(async () => {
    state.jar.clear();
    state.setCalls.length = 0;
    state.emails.length = 0;
    await resetAuthDb();
    base = new Date();
    setNow(base);
  });

  afterEach(() => setNow(null));

  it("returns the same 200 response for known and unknown emails", async () => {
    const { user } = await createActiveUser();
    const known = await loginCode(request("/api/auth/login-code", { email: user.email }));
    const unknownEmail = randomEmail("nobody");
    const unknown = await loginCode(request("/api/auth/login-code", { email: unknownEmail }));
    expect(known.status).toBe(200);
    expect(await known.json()).toEqual(await unknown.json());

    // A second request inside the 60s cooldown must not distinguish them
    // either (no 429 oracle for registered addresses).
    const knownAgain = await loginCode(request("/api/auth/login-code", { email: user.email }));
    const unknownAgain = await loginCode(request("/api/auth/login-code", { email: unknownEmail }));
    expect(knownAgain.status).toBe(200);
    expect(unknownAgain.status).toBe(200);
    expect(await knownAgain.json()).toEqual(await unknownAgain.json());
  });

  it("rejects cross-origin state changes", async () => {
    const response = await loginCode(request("/api/auth/login-code", { email: "a@example.test" }, { origin: "https://evil.example" }));
    expect(response.status).toBe(403);
    expect(state.emails).toHaveLength(0);
  });

  it("sets a secure-shaped cookie and creates a session after a correct code", async () => {
    const { user } = await createActiveUser();
    await loginCode(request("/api/auth/login-code", { email: user.email }));
    const response = await verifyCode(request("/api/auth/verify-code", { email: user.email, code: codeFromEmail() }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, mfaRequired: false, data: { mfaRequired: false, homePath: "/w" } });
    expect(state.setCalls).toHaveLength(2);
    expect(state.setCalls[0]).toMatchObject({ name: "__Host-session", options: { httpOnly: true, sameSite: "lax", path: "/" } });
    expect(state.setCalls[1]).toMatchObject({ name: "theme", value: "light" });

    const token = state.jar.get("__Host-session");
    expect(token).toBeTruthy();
    const rows = await db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).toBe(sha256Hex(token ?? ""));
  });

  it("returns a generic error for a wrong code and writes no session", async () => {
    const { user } = await createActiveUser();
    const response = await verifyCode(request("/api/auth/verify-code", { email: user.email, code: "999999" }));
    expect(response.status).toBe(400);
    expect((await response.json()).error.message).toBe("That code is not valid or has expired.");
    expect(state.jar.size).toBe(0);
  });

  it("rate limits repeated 2FA setup requests for a session", async () => {
    const { user } = await createActiveUser();
    const { token } = await insertSession(user.id);
    state.jar.set("__Host-session", token);
    for (let index = 0; index < 10; index += 1) {
      const response = await setupTotpRoute(request("/api/auth/2fa/setup", {}));
      expect(response.status).toBe(200);
    }
    const limited = await setupTotpRoute(request("/api/auth/2fa/setup", {}));
    expect(limited.status).toBe(429);
  });

  it("signs in a system admin who has not configured 2FA, with no pending step", async () => {
    const { user } = await createActiveUser();
    // System admins hold no memberships: drop the one the helper created.
    await db.delete(memberships).where(eq(memberships.userId, user.id));
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, user.id));
    await insertLoginCode(user.email, "424242");
    const response = await verifyCode(request("/api/auth/verify-code", { email: user.email, code: "424242" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, mfaRequired: false, data: { mfaRequired: false, homePath: "/admin" } });
    expect(state.jar.get("__Host-session")).toBeTruthy();
    const rows = await db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.mfaPending).toBe(false);
  });

  it("revokes the session on logout and clears the cookie", async () => {
    const { user } = await createActiveUser();
    const pending = await insertSession(user.id);
    state.jar.set("__Host-session", pending.token);
    const response = await logout(request("/api/auth/logout", {}));
    expect(response.status).toBe(200);
    // A __Host- cookie is cleared by overwriting it with Secure + Max-Age=0.
    expect(state.jar.get("__Host-session")).toBe("");
    const [row] = await db.select().from(sessions).where(eq(sessions.id, pending.row.id));
    expect(row?.revokedAt).not.toBeNull();
  });

  it("lets a pending session verify a recovery code but not reach settings", async () => {
    const { user } = await createActiveUser();
    const pending = await insertSession(user.id, { mfaPending: true });
    state.jar.set("__Host-session", pending.token);
    expect((await setupTotpRoute(request("/api/auth/2fa/setup", {}))).status).toBe(401);

    await db.update(users).set({ totpEnabled: true }).where(eq(users.id, user.id));
    await insertRecoveryCode(user.id, "K7M2X9QWPA");
    const verified = await recoveryCode(request("/api/auth/recovery-code", { code: "k7m2x9qwpa" }));
    expect(verified.status).toBe(200);
    const [row] = await db.select().from(sessions).where(eq(sessions.id, pending.row.id));
    expect(row?.mfaPending).toBe(false);
    expect((await verifyTotpRoute(request("/api/auth/2fa/verify", { code: "123456" }))).status).toBe(401);
  });

  it("refuses to sign in an existing account from an invite link", async () => {
    const { user: victim } = await createActiveUser();
    const { user: attacker, workspace } = await createActiveUser();
    const token = "invite-token-for-takeover-test";
    await insertInvite(workspace.id, attacker.id, token, { email: victim.email });

    const response = await acceptInviteRoute(request("/api/auth/invite", { token, name: "Mallory" }));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "sign_in_required" } });
    expect(state.jar.has("__Host-session")).toBe(false);
  });

  it("does not give a new session more second-factor attempts", async () => {
    const { user } = await createActiveUser();
    await db.update(users).set({ totpEnabled: true }).where(eq(users.id, user.id));
    const attempt = async () => {
      state.jar.set("__Host-session", (await insertSession(user.id, { mfaPending: true })).token);
      return recoveryCode(request("/api/auth/recovery-code", { code: "AAAAAAAAAA" }));
    };
    for (let i = 0; i < 10; i++) expect((await attempt()).status).toBe(400);
    expect((await attempt()).status).toBe(429);
  });

  it("accepts an invite and sets the session cookie", async () => {
    const { user, workspace } = await createActiveUser();
    const token = "invite-token-for-route-test";
    const email = randomEmail("invitee");
    await insertInvite(workspace.id, user.id, token, { email });
    const attackerEmail = randomEmail("attacker");

    const response = await acceptInviteRoute(request("/api/auth/invite", { token, name: "Grace Hopper", email: attackerEmail }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true });
    expect(state.jar.get("__Host-session")).toBeTruthy();
    const [invite] = await db
      .select()
      .from(invites)
      .where(eq(invites.tokenHash, sha256Hex(token)));
    expect(invite?.acceptedAt).not.toBeNull();
    const [created] = await db.select().from(users).where(eq(users.email, email));
    expect(created?.name).toBe("Grace Hopper");
    expect(await db.select().from(users).where(eq(users.email, attackerEmail))).toHaveLength(0);
  });

  it("exchanges a magic link once via POST; GET only redirects to the confirmation page", async () => {
    const { user } = await createActiveUser();
    await loginCode(request("/api/auth/login-code", { email: user.email }));
    const linkInput = state.emails.at(-1)?.[1] as { magicLink?: string };
    const linkUrl = new URL(linkInput.magicLink ?? env.APP_URL);
    const token = linkUrl.pathname.split("/").filter(Boolean).at(-1) ?? "";

    // GET (scanners/prefetchers/bookmarks) must not consume the token.
    const landing = await magic(new Request(`${env.APP_URL}/api/auth/magic?token=${encodeURIComponent(token)}`));
    expect(landing.status).toBe(307);
    expect(landing.headers.get("location")).toContain(`/auth/magic/${token}`);
    expect(state.jar.has("__Host-session")).toBe(false);

    const exchange = (value: string) => magicExchange(request("/api/auth/magic", { token: value }));
    const response = await exchange(token);
    expect(response.status).toBe(200);
    expect(state.jar.get("__Host-session")).toBeTruthy();
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(1);

    // Single use: replaying the exchange fails.
    expect((await exchange(token)).status).toBe(401);
  });
});
