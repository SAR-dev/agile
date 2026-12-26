import "server-only";

import { createHash } from "node:crypto";
import { and, eq, getTableColumns, gt, isNull, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "@/db/index";
import { sessions, users } from "@/db/schema/identity";
import { newToken } from "@/lib/auth/crypto";
import { now } from "@/lib/time";

export const SESSION_COOKIE = "__Host-session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LAST_SEEN_INTERVAL_MS = 5 * 60 * 1000;

export type Session = { id: string; userId: string; mfaPending: boolean; expiresAt: Date };
export type SessionOptions = { userAgent?: string; ip?: string; mfaPending?: boolean };
type SessionRow = {
  id: string;
  userId: string;
  mfaPending: boolean;
  expiresAt: Date;
  lastSeenAt: Date | null;
  revokedAt: Date | null;
  userAgent: string | null;
  ip: string | null;
  createdAt: Date;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Exported so the invite transaction can create its session atomically. */
export function newSessionValues(userId: string, opts: SessionOptions = {}) {
  const token = newToken();
  return {
    token,
    values: {
      userId,
      tokenHash: hashToken(token),
      mfaPending: opts.mfaPending ?? false,
      expiresAt: new Date(now().getTime() + SESSION_TTL_MS),
      lastSeenAt: now(),
      userAgent: opts.userAgent,
      ip: opts.ip,
    },
  };
}

function toSession(row: Pick<SessionRow, "id" | "userId" | "mfaPending" | "expiresAt">): Session {
  return { id: row.id, userId: row.userId, mfaPending: row.mfaPending, expiresAt: row.expiresAt };
}

/** Loads a session by its raw token. Kept separate from cookie access so it is testable. */
export async function loadSessionByToken(token: string): Promise<Session | null> {
  // Joined with the account: a sign-in that raced a deactivation can leave an
  // unrevoked session behind, and it must still be dead.
  const [row] = await db
    .select(getTableColumns(sessions))
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), isNull(sessions.revokedAt), isNull(users.deactivatedAt)))
    .limit(1);
  if (!row || row.expiresAt.getTime() <= now().getTime()) return null;

  const seen = row.lastSeenAt?.getTime() ?? 0;
  if (now().getTime() - seen >= LAST_SEEN_INTERVAL_MS) {
    await db
      .update(sessions)
      .set({ lastSeenAt: now() })
      .where(and(eq(sessions.id, row.id), isNull(sessions.revokedAt)));
  }
  return toSession(row);
}

/**
 * Returns the row even when mfaPending is true; callers must check that
 * flag. Memoized per request: layouts, pages and actions share one load.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  return token ? loadSessionByToken(token) : null;
});

/** App routes use this: a pending session is treated as logged out. */
export async function getVerifiedSession(): Promise<Session | null> {
  const session = await getSession();
  return session && !session.mfaPending ? session : null;
}

export async function createSession(userId: string, opts: SessionOptions = {}): Promise<{ token: string; session: Session }> {
  const { token, values } = newSessionValues(userId, opts);
  const [row] = await db.insert(sessions).values(values).returning({
    id: sessions.id,
    userId: sessions.userId,
    mfaPending: sessions.mfaPending,
    expiresAt: sessions.expiresAt,
  });
  if (!row) throw new Error("Could not create session");
  return { token, session: toSession(row) };
}

export function sessionCookieOptions() {
  // The __Host- prefix requires the Secure attribute unconditionally, otherwise
  // browsers drop the cookie entirely (dev uses http://localhost, a secure context).
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  };
}

export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, sessionCookieOptions());
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  // A __Host- cookie can only be overwritten/deleted with Secure and Path=/.
  // store.delete() omits Secure, so browsers silently keep the session cookie.
  store.set(SESSION_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
}

export async function revokeSession(id: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: now() })
    .where(and(eq(sessions.id, id), isNull(sessions.revokedAt)));
}

export async function revokeAllExcept(userId: string, currentId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: now() })
    .where(and(eq(sessions.userId, userId), ne(sessions.id, currentId), isNull(sessions.revokedAt)));
}

export async function listSessions(userId: string): Promise<SessionRow[]> {
  return db
    .select({
      id: sessions.id,
      userId: sessions.userId,
      mfaPending: sessions.mfaPending,
      expiresAt: sessions.expiresAt,
      lastSeenAt: sessions.lastSeenAt,
      revokedAt: sessions.revokedAt,
      userAgent: sessions.userAgent,
      ip: sessions.ip,
      createdAt: sessions.createdAt,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt), gt(sessions.expiresAt, now())))
    .orderBy(sessions.createdAt);
}

/** Used after 2FA is completed and after 2FA is enabled or disabled. */
export async function clearMfaPending(sessionId: string, userId?: string): Promise<void> {
  const conditions = [eq(sessions.id, sessionId), eq(sessions.mfaPending, true)];
  if (userId) conditions.push(eq(sessions.userId, userId));
  await db
    .update(sessions)
    .set({ mfaPending: false })
    .where(and(...conditions));
}

/**
 * Completes MFA for a pending session and rotates its token: clearing the
 * flag alone would leave a copied pre-MFA cookie fully authenticated once
 * the victim finishes 2FA. Returns the rotated session token for the cookie.
 */
export async function completeMfa(sessionId: string, userId: string): Promise<string> {
  await clearMfaPending(sessionId, userId);
  const { token } = await rotateSession(sessionId);
  return token;
}

export async function rotateSession(oldId: string): Promise<{ token: string; session: Session }> {
  return db.transaction(async (tx) => {
    const [old] = await tx.select().from(sessions).where(eq(sessions.id, oldId)).for("update").limit(1);
    if (!old || old.revokedAt || old.expiresAt.getTime() <= now().getTime()) throw new Error("Invalid session");

    const { token, values } = newSessionValues(old.userId, {
      userAgent: old.userAgent ?? undefined,
      ip: old.ip ?? undefined,
      mfaPending: old.mfaPending,
    });
    const [created] = await tx.insert(sessions).values(values).returning({
      id: sessions.id,
      userId: sessions.userId,
      mfaPending: sessions.mfaPending,
      expiresAt: sessions.expiresAt,
    });
    if (!created) throw new Error("Could not rotate session");
    await tx.update(sessions).set({ revokedAt: now() }).where(eq(sessions.id, oldId));
    return { token, session: toSession(created) };
  });
}
