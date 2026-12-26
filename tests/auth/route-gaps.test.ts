import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as confirmTotpRoute } from "@/app/api/auth/2fa/confirm/route";
import { POST as disableTotpRoute } from "@/app/api/auth/2fa/disable/route";
import { POST as regenerateRoute } from "@/app/api/auth/2fa/regenerate/route";
import { POST as setupTotpRoute } from "@/app/api/auth/2fa/setup/route";
import { GET as oidcCallback } from "@/app/api/auth/oidc/callback/route";
import { GET as oidcLogin } from "@/app/api/auth/oidc/login/route";
import { POST as resendCode } from "@/app/api/auth/resend/route";
import { GET as listSessionsRoute, DELETE as revokeOthers, POST as revokeSessionRoute } from "@/app/api/auth/sessions/route";
import { db } from "@/db/index";
import { loginCodes, sessions, users } from "@/db/schema/identity";
import { newToken } from "@/lib/auth/crypto";
import { loadSessionByToken } from "@/lib/auth/session";
import { confirmTotp, generateTotpCode, setupTotp } from "@/lib/auth/totp";
import { env } from "@/lib/env";
import { setNow } from "@/lib/time";
import { createActiveUser, insertSession, resetAuthDb } from "./helpers";

/**
 * HTTP-layer coverage for the auth routes the original routes.test.ts did
 * not exercise: 2FA confirm/disable/regenerate, sessions list/revoke,
 * the resend cooldown, and the OIDC entry points (unconfigured paths).
 */

const state = vi.hoisted(() => ({
  jar: new Map<string, string>(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => {
      state.jar.set(name, value);
    },
    delete: (name: string) => state.jar.delete(name),
  }),
}));

vi.mock("@/lib/email", () => ({
  sendLoginCodeEmail: () => Promise.resolve(),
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

async function loginAs(userId: string): Promise<string> {
  const token = newToken();
  await insertSession(userId, { token });
  state.jar.set("__Host-session", token);
  return token;
}

async function enabledTotpUser() {
  const { user } = await createActiveUser();
  const { secret } = await setupTotp(user.id);
  await confirmTotp(user.id, generateTotpCode(secret));
  return { user, secret };
}

beforeEach(async () => {
  state.jar.clear();
  await resetAuthDb();
  setNow(new Date());
});

afterEach(() => setNow(null));

describe("2FA management routes", () => {
  it("confirms setup through the route and rejects a wrong code", async () => {
    const { user } = await createActiveUser();
    const oldToken = await loginAs(user.id);

    const setupRes = await setupTotpRoute(request("/api/auth/2fa/setup", {}));
    expect(setupRes.status).toBe(200);
    const setupBody = (await setupRes.json()) as { data: { secret: string } };
    const secret = setupBody.data.secret;
    expect(secret).toBeTruthy();

    const wrong = await confirmTotpRoute(request("/api/auth/2fa/confirm", { code: "000000" }));
    expect(wrong.status).not.toBe(200);
    const [before] = await db.select().from(users).where(eq(users.id, user.id));
    expect(before?.totpEnabled).toBe(false);

    const ok = await confirmTotpRoute(request("/api/auth/2fa/confirm", { code: generateTotpCode(secret) }));
    expect(ok.status).toBe(200);
    const [after] = await db.select().from(users).where(eq(users.id, user.id));
    expect(after?.totpEnabled).toBe(true);

    // F9: the pre-2FA cookie is dead and the rotated one authenticates.
    const newToken = state.jar.get("__Host-session");
    expect(newToken).toBeTruthy();
    expect(newToken).not.toBe(oldToken);
    await expect(loadSessionByToken(oldToken)).resolves.toBeNull();
    await expect(loadSessionByToken(newToken ?? "")).resolves.toMatchObject({ userId: user.id, mfaPending: false });
  });

  it("regenerates recovery codes with a fresh code and disables 2FA with a fresh code", async () => {
    const { user, secret } = await enabledTotpUser();
    await loginAs(user.id);
    // Each TOTP step is single-use, so advance the clock between fresh codes.
    const base = Date.now();
    setNow(new Date(base + 31_000));

    const regenerated = await regenerateRoute(request("/api/auth/2fa/regenerate", { code: generateTotpCode(secret) }));
    expect(regenerated.status).toBe(200);
    const regenBody = (await regenerated.json()) as { data: { recoveryCodes: string[] } };
    expect(regenBody.data.recoveryCodes).toHaveLength(10);

    setNow(new Date(base + 62_000));
    const disabled = await disableTotpRoute(request("/api/auth/2fa/disable", { code: generateTotpCode(secret) }));
    expect(disabled.status).toBe(200);
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row?.totpEnabled).toBe(false);
  });

  it("rejects 2FA management without a verified session", async () => {
    expect((await confirmTotpRoute(request("/api/auth/2fa/confirm", { code: "123456" }))).status).toBe(401);
    expect((await disableTotpRoute(request("/api/auth/2fa/disable", { code: "123456" }))).status).toBe(401);
    expect((await regenerateRoute(request("/api/auth/2fa/regenerate", { code: "123456" }))).status).toBe(401);
  });
});

describe("sessions routes", () => {
  it("lists sessions, revokes one by id, and revokes all others", async () => {
    const { user } = await createActiveUser();
    const other = await createActiveUser();
    const mine = await loginAs(user.id);
    const second = await insertSession(user.id);
    const foreign = await insertSession(other.user.id);

    const list = await listSessionsRoute();
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as { data: { sessions: { id: string }[] } };
    const ids = listBody.data.sessions.map((row) => row.id);
    expect(ids).toContain(second.row.id);
    expect(ids).not.toContain(foreign.row.id);

    const revoked = await revokeSessionRoute(request("/api/auth/sessions", { id: second.row.id }));
    expect(revoked.status).toBe(200);
    const [secondRow] = await db.select().from(sessions).where(eq(sessions.id, second.row.id));
    expect(secondRow?.revokedAt).not.toBeNull();

    const crossUser = await revokeSessionRoute(request("/api/auth/sessions", { id: foreign.row.id }));
    expect(crossUser.status).toBe(404);

    const third = await insertSession(user.id);
    const all = await revokeOthers(new Request(`${env.APP_URL}/api/auth/sessions`, { method: "DELETE", headers: { origin: env.APP_URL } }));
    expect(all.status).toBe(200);
    const [thirdRow] = await db.select().from(sessions).where(eq(sessions.id, third.row.id));
    expect(thirdRow?.revokedAt).not.toBeNull();
    const [mineRow] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, (await import("@/lib/auth/crypto")).sha256Hex(mine)));
    expect(mineRow?.revokedAt).toBeNull();
  });

  it("401s without a session", async () => {
    expect((await listSessionsRoute()).status).toBe(401);
    expect((await revokeSessionRoute(request("/api/auth/sessions", { id: crypto.randomUUID() }))).status).toBe(401);
  });
});

describe("resend route", () => {
  it("sends a fresh code once, then silently honors the cooldown", async () => {
    const email = "resend-user@example.test";
    await createActiveUser(email);

    const first = await resendCode(request("/api/auth/resend", { email }));
    expect(first.status).toBe(200);
    const codesAfterFirst = await db.select().from(loginCodes).where(eq(loginCodes.email, email));
    expect(codesAfterFirst).toHaveLength(1);

    const second = await resendCode(request("/api/auth/resend", { email }));
    expect(second.status).toBe(200);
    const codesAfterSecond = await db.select().from(loginCodes).where(eq(loginCodes.email, email));
    expect(codesAfterSecond).toHaveLength(1);
  });
});

describe("OIDC entry points (unconfigured)", () => {
  it("redirects login and callback to the failure page when OIDC is not configured", async () => {
    const login = await oidcLogin(new Request(`${env.APP_URL}/api/auth/oidc/login`));
    expect(login.status).toBeGreaterThanOrEqual(300);
    expect(login.status).toBeLessThan(400);
    expect(login.headers.get("location")).toContain("oidc_failed");

    const callback = await oidcCallback(new Request(`${env.APP_URL}/api/auth/oidc/callback?code=x&state=y`));
    expect(callback.status).toBeGreaterThanOrEqual(300);
    expect(callback.status).toBeLessThan(400);
    expect(callback.headers.get("location")).toContain("oidc_failed");
  });
});
