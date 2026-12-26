import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { loginCodes, users } from "@/db/schema/identity";
import { memberships } from "@/db/schema/workspaces";
import { requestLoginCode, verifyLoginCode, verifyMagicToken } from "@/lib/auth/codes";
import { setNow } from "@/lib/time";
import { createActiveUser, insertLoginCode, randomEmail, resetAuthDb } from "./helpers";

const sent = vi.hoisted(() => ({ calls: [] as unknown[][] }));

vi.mock("@/lib/email", () => ({
  sendLoginCodeEmail: (...args: unknown[]) => {
    sent.calls.push(args);
    return Promise.resolve();
  },
  sendInviteEmail: () => Promise.resolve(),
  sendTestEmail: () => Promise.resolve(),
}));

function sentCode(): string {
  const input = sent.calls.at(-1)?.[1];
  return typeof input === "string" ? input : (input as { code: string }).code;
}

function sentMagicToken(): string {
  const input = sent.calls.at(-1)?.[1];
  if (typeof input === "string") return input;
  const link = (input as { magicLink: string }).magicLink;
  const url = new URL(link);
  // Magic links now land on /auth/magic/<token> (POST exchange), not ?token=.
  return url.searchParams.get("token") ?? url.pathname.split("/").filter(Boolean).at(-1) ?? "";
}

describe("login codes", () => {
  let base: Date;

  beforeEach(async () => {
    sent.calls.length = 0;
    await resetAuthDb();
    base = new Date();
    setNow(base);
  });

  afterEach(() => setNow(null));

  it("sends a code only to an active user with a membership", async () => {
    const { user } = await createActiveUser();
    await requestLoginCode(user.email, "203.0.113.10");
    expect(sent.calls).toHaveLength(1);
    expect(await db.select().from(loginCodes).where(eq(loginCodes.email, user.email))).toHaveLength(1);
  });

  it("returns void, sends nothing and writes nothing for an unknown email", async () => {
    const unknown = randomEmail("nobody");
    await expect(requestLoginCode(unknown, "203.0.113.11")).resolves.toBeUndefined();
    expect(sent.calls).toHaveLength(0);
    expect(await db.select().from(loginCodes).where(eq(loginCodes.email, unknown))).toHaveLength(0);
  });

  it("refuses codes for deactivated users and users without memberships", async () => {
    const { user, workspace } = await createActiveUser();
    await db.delete(memberships).where(eq(memberships.userId, user.id));
    await expect(requestLoginCode(user.email, "203.0.113.12")).resolves.toBeUndefined();
    expect(sent.calls).toHaveLength(0);

    await db.insert(memberships).values({ workspaceId: workspace.id, userId: user.id, role: "member" });
    await db.update(users).set({ deactivatedAt: base }).where(eq(users.id, user.id));
    await expect(requestLoginCode(user.email, "203.0.113.12")).resolves.toBeUndefined();
    expect(sent.calls).toHaveLength(0);
  });

  it("rejects an expired code", async () => {
    const { user } = await createActiveUser();
    await requestLoginCode(user.email, "203.0.113.13");
    const code = sentCode();
    setNow(new Date(base.getTime() + 10 * 60 * 1000 + 1000));
    expect(await verifyLoginCode(user.email, code, "203.0.113.14")).toMatchObject({ ok: false });
  });

  it("allows a code once only", async () => {
    const { user } = await createActiveUser();
    await requestLoginCode(user.email, "203.0.113.15");
    const code = sentCode();
    expect(await verifyLoginCode(user.email, code, "203.0.113.15")).toMatchObject({ ok: true, userId: user.id });
    expect(await verifyLoginCode(user.email, code, "203.0.113.15")).toMatchObject({ ok: false });
  });

  it("locks a code after five wrong attempts", async () => {
    const { user } = await createActiveUser();
    await requestLoginCode(user.email, "203.0.113.16");
    const code = sentCode();
    const wrong = code === "000000" ? "111111" : "000000";
    for (let index = 0; index < 5; index += 1) {
      expect(await verifyLoginCode(user.email, wrong, "203.0.113.17")).toMatchObject({ ok: false });
    }
    expect(await verifyLoginCode(user.email, code, "203.0.113.17")).toMatchObject({ ok: false });
    const [row] = await db.select().from(loginCodes);
    expect(row?.attempts).toBe(5);
  });

  it("enforces a 60s resend cooldown and invalidates the previous code", async () => {
    const { user } = await createActiveUser();
    await requestLoginCode(user.email, "203.0.113.18");
    const firstCode = sentCode();
    // Inside the cooldown the request resolves silently (no throw, no new
    // code, no new mail) so the response cannot reveal the account exists.
    await expect(requestLoginCode(user.email, "203.0.113.18")).resolves.toBeUndefined();
    expect(sentCode()).toBe(firstCode);

    setNow(new Date(base.getTime() + 61_000));
    await requestLoginCode(user.email, "203.0.113.18");
    const secondCode = sentCode();
    expect(secondCode).not.toBe(firstCode);
    expect(await verifyLoginCode(user.email, firstCode, "203.0.113.19")).toMatchObject({ ok: false });
    expect(await verifyLoginCode(user.email, secondCode, "203.0.113.19")).toMatchObject({ ok: true });
  });

  it("accepts a magic link token only once", async () => {
    const { user } = await createActiveUser();
    await requestLoginCode(user.email, "203.0.113.20");
    const token = sentMagicToken();
    expect(token).not.toBe("");
    expect(await verifyMagicToken(token, "203.0.113.21")).toMatchObject({ ok: true, userId: user.id });
    expect(await verifyMagicToken(token, "203.0.113.21")).toMatchObject({ ok: false });
  });

  it("accepts a magic link for a system admin without 2FA, with no pending step", async () => {
    const { user } = await createActiveUser();
    // System admins hold no memberships: drop the one the helper created.
    await db.delete(memberships).where(eq(memberships.userId, user.id));
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, user.id));
    await requestLoginCode(user.email, "203.0.113.22");
    const token = sentMagicToken();
    expect(await verifyMagicToken(token, "203.0.113.23")).toMatchObject({ ok: true, userId: user.id, mfaPending: false });
  });

  it("uses the HMAC hash at rest, never the code", async () => {
    const email = randomEmail("hash");
    const { row } = await insertLoginCode(email, "123456");
    expect(row.codeHash).not.toContain("123456");
    expect(row.codeHash).toMatch(/^[a-f0-9]{64}$/);
  });
});
