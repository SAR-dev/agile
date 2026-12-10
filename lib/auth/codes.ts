import { randomInt } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { loginCodes, users } from "@/db/schema/identity";
import { defaultLocale, type Locale } from "@/i18n/config";
import { codeHash, newToken, safeEqualHex, sha256Hex } from "@/lib/auth/crypto";
import { sendLoginCode } from "@/lib/auth/mail";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { findLoginUserByEmail } from "@/lib/auth/user";
import { RateLimitError, ValidationError } from "@/lib/errors";
import { now } from "@/lib/time";

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const HOUR_MS = 60 * 60 * 1000;
const INVALID = { ok: false as const, error: "That code is not valid or has expired." };

/** System admins cannot hold a passwordless-only account. */
function assertAdminTotpReady(user: { systemRole: "user" | "admin"; totpEnabled: boolean }): void {
  if (user.systemRole === "admin" && !user.totpEnabled) {
    throw new ValidationError("System admins must set up two-factor authentication before signing in.");
  }
}

export type LoginResult = { ok: true; userId: string; mfaPending: boolean } | { ok: false; error: string };

function normalize(email: string): string {
  return email.trim().toLowerCase();
}

/** Always resolves to void: unknown emails get no row and no email, but the same response. */
export async function requestLoginCode(email: string, ip: string, locale: Locale = defaultLocale): Promise<void> {
  const address = normalize(email);
  await checkRateLimit(`login:email:${address}`, 5, HOUR_MS);
  await checkRateLimit(`login:ip:${ip}`, 20, HOUR_MS);
  await assertResendCooldown(address);

  const user = await findLoginUserByEmail(address);
  if (!user) return;

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const magicToken = newToken();
  await db.transaction(async (tx) => {
    await tx
      .update(loginCodes)
      .set({ usedAt: now() })
      .where(and(eq(loginCodes.email, address), isNull(loginCodes.usedAt)));
    await tx.insert(loginCodes).values({
      email: address,
      codeHash: codeHash(address, code),
      tokenHash: sha256Hex(magicToken),
      expiresAt: new Date(now().getTime() + CODE_TTL_MS),
      ip,
    });
  });
  await sendLoginCode(address, code, magicToken, locale);
}

/** A new code invalidates older ones, but no more than one per minute. */
export async function assertResendCooldown(email: string): Promise<void> {
  const [latest] = await db
    .select({ createdAt: loginCodes.createdAt })
    .from(loginCodes)
    .where(eq(loginCodes.email, normalize(email)))
    .orderBy(desc(loginCodes.createdAt))
    .limit(1);
  if (latest && now().getTime() - latest.createdAt.getTime() < RESEND_COOLDOWN_MS) throw new RateLimitError();
}

export async function verifyLoginCode(email: string, code: string, ip: string): Promise<LoginResult> {
  await checkRateLimit(`verify:ip:${ip}`, 10, 15 * 60 * 1000);
  const address = normalize(email);
  if (!/^\d{6}$/.test(code)) return INVALID;

  const [row] = await db
    .select()
    .from(loginCodes)
    .where(and(eq(loginCodes.email, address), isNull(loginCodes.usedAt), gt(loginCodes.expiresAt, now())))
    .orderBy(desc(loginCodes.createdAt))
    .limit(1);
  if (!row || row.attempts >= MAX_ATTEMPTS) return INVALID;

  if (!safeEqualHex(codeHash(address, code), row.codeHash)) {
    await db
      .update(loginCodes)
      .set({ attempts: sql`${loginCodes.attempts} + 1` })
      .where(and(eq(loginCodes.id, row.id), sql`${loginCodes.attempts} < ${MAX_ATTEMPTS}`));
    return INVALID;
  }

  const user = await findLoginUserByEmail(address);
  if (!user) return INVALID;
  assertAdminTotpReady(user);

  const consumed = await db
    .update(loginCodes)
    .set({ usedAt: now() })
    .where(and(eq(loginCodes.id, row.id), isNull(loginCodes.usedAt)))
    .returning({ id: loginCodes.id });
  if (consumed.length === 0) return INVALID;

  await db.update(users).set({ lastLoginAt: now() }).where(eq(users.id, user.id));
  return { ok: true, userId: user.id, mfaPending: user.totpEnabled };
}

export async function verifyMagicToken(token: string, ip: string): Promise<LoginResult> {
  await checkRateLimit(`verify:ip:${ip}`, 10, 15 * 60 * 1000);
  const [row] = await db
    .select()
    .from(loginCodes)
    .where(and(eq(loginCodes.tokenHash, sha256Hex(token)), isNull(loginCodes.usedAt), gt(loginCodes.expiresAt, now())))
    .limit(1);
  if (!row) return INVALID;

  const user = await findLoginUserByEmail(row.email);
  if (!user) return INVALID;
  assertAdminTotpReady(user);

  const consumed = await db
    .update(loginCodes)
    .set({ usedAt: now() })
    .where(and(eq(loginCodes.id, row.id), isNull(loginCodes.usedAt)))
    .returning({ id: loginCodes.id });
  if (consumed.length === 0) return INVALID;

  return { ok: true, userId: user.id, mfaPending: user.totpEnabled };
}
