import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { sessions } from "@/db/schema/identity";
import { sha256Hex } from "@/lib/auth/crypto";
import {
  clearMfaPending,
  createSession,
  listSessions,
  loadSessionByToken,
  revokeAllExcept,
  revokeSession,
  rotateSession,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth/session";
import { setNow } from "@/lib/time";
import { createActiveUser, insertSession, resetAuthDb } from "./helpers";

describe("sessions", () => {
  let base: Date;

  beforeEach(async () => {
    await resetAuthDb();
    base = new Date();
    setNow(base);
  });

  afterEach(() => setNow(null));

  it("uses an HttpOnly, Secure, SameSite=Lax cookie scoped to / with a 30 day lifetime", () => {
    expect(SESSION_COOKIE).toBe("__Host-session");
    const options = sessionCookieOptions();
    expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
    // The __Host- prefix requires Secure unconditionally, or browsers drop the cookie.
    expect(options.secure).toBe(true);
  });

  it("stores only a SHA-256 hash of the token", async () => {
    const { user } = await createActiveUser();
    const { token, session } = await createSession(user.id, { ip: "203.0.113.30", userAgent: "test" });
    const row = await db.select().from(sessions).where(eq(sessions.id, session.id));
    expect(row[0]?.tokenHash).toBe(sha256Hex(token));
    expect(row[0]?.tokenHash).not.toBe(token);
    expect(await loadSessionByToken(token)).toMatchObject({ userId: user.id, mfaPending: false });
  });

  it("rejects revoked, expired and unknown sessions", async () => {
    const { user } = await createActiveUser();
    const revoked = await insertSession(user.id, { revokedAt: base });
    const expired = await insertSession(user.id, { ttlMs: -1000 });
    expect(await loadSessionByToken(revoked.token)).toBeNull();
    expect(await loadSessionByToken(expired.token)).toBeNull();
    expect(await loadSessionByToken("unknown-token")).toBeNull();
  });

  it("keeps mfaPending on the session until 2FA is cleared", async () => {
    const { user } = await createActiveUser();
    const pending = await insertSession(user.id, { mfaPending: true });
    expect(await loadSessionByToken(pending.token)).toMatchObject({ mfaPending: true });

    await clearMfaPending(pending.row.id, "00000000-0000-4000-8000-000000000000");
    expect(await loadSessionByToken(pending.token)).toMatchObject({ mfaPending: true });

    await clearMfaPending(pending.row.id, user.id);
    expect(await loadSessionByToken(pending.token)).toMatchObject({ mfaPending: false });
  });

  it("revokes one session or all sessions except the current one", async () => {
    const { user } = await createActiveUser();
    const current = await insertSession(user.id);
    const other = await insertSession(user.id);
    await revokeAllExcept(user.id, current.row.id);
    expect(await loadSessionByToken(current.token)).not.toBeNull();
    expect(await loadSessionByToken(other.token)).toBeNull();

    await revokeSession(current.row.id);
    expect(await loadSessionByToken(current.token)).toBeNull();
    expect(await listSessions(user.id)).toHaveLength(0);
  });

  it("rotates the session id, preserving the user and mfa flag", async () => {
    const { user } = await createActiveUser();
    const original = await insertSession(user.id, { mfaPending: true });
    const rotated = await rotateSession(original.row.id);
    expect(rotated.token).not.toBe(original.token);
    expect(rotated.session).toMatchObject({ userId: user.id, mfaPending: true });
    expect(await loadSessionByToken(original.token)).toBeNull();
    expect(await loadSessionByToken(rotated.token)).not.toBeNull();
  });

  it("updates last_seen_at only when it is stale", async () => {
    const { user } = await createActiveUser();
    const { token, row } = await insertSession(user.id);
    await db
      .update(sessions)
      .set({ lastSeenAt: new Date(base.getTime() - 10 * 60 * 1000) })
      .where(eq(sessions.id, row.id));
    await loadSessionByToken(token);
    const [updated] = await db.select().from(sessions).where(eq(sessions.id, row.id));
    expect(updated?.lastSeenAt?.getTime()).toBe(base.getTime());

    setNow(new Date(base.getTime() + 60_000));
    await loadSessionByToken(token);
    const [unchanged] = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.id, row.id)));
    expect(unchanged?.lastSeenAt?.getTime()).toBe(base.getTime());
  });
});
