import { randomInt } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db/index";
import { loginCodes, users } from "@/db/schema/identity";
import { defaultLocale, type Locale } from "@/i18n/config";
import { codeHash, newToken, safeEqualHex, sha256Hex } from "@/lib/auth/crypto";
import { isDemoLogin } from "@/lib/auth/demo";
import { sendLoginCode } from "@/lib/auth/mail";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { findLoginUserByEmail } from "@/lib/auth/user";
import { RateLimitError } from "@/lib/errors";
import { now } from "@/lib/time";

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const HOUR_MS = 60 * 60 * 1000;
const INVALID = { ok: false as const, error: "That code is not valid or has expired." };

export type LoginResult = { ok: true; userId: string; mfaPending: boolean } | { ok: false; error: string };

function normalize(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Always resolves to void and never throws for the cooldown: unknown
 * emails, deactivated accounts and addresses inside the 60s resend
 * cooldown all get the identical response (a code row exists only for
 * known users, so surfacing the cooldown would enumerate accounts).
 * The mail itself is dispatched after the response where the runtime
 * supports it, so known addresses do not answer measurably slower.
 */
export async function requestLoginCode(email: string, ip: string, locale: Locale = defaultLocale): Promise<void> {
  const address = normalize(email);
  await checkRateLimit(`login:email:${address}`, 5, HOUR_MS);
  await checkRateLimit(`login:ip:${ip}`, 20, HOUR_MS);

  const user = await findLoginUserByEmail(address);
  if (!user) return;
  if (await inResendCooldown(address)) return;

  const { code, magicToken } = await ticketLoginCode(address, ip);
  const deliver = () => sendLoginCode(address, code, magicToken, locale);
  try {
    // Route-handler context: respond first, mail after (equalizes timing
    // with the unknown-email path). Direct service calls in tests have no
    // request context and fall back to awaiting the send.
    after(deliver);
  } catch {
    await deliver();
  }
}

/**
 * Creates a login code row and returns the plaintext code and magic token. By default a new code
 * invalidates the older unused ones; demo sign-in keeps them so two people can pick the same
 * shared demo account at once without invalidating each other's code.
 */
async function ticketLoginCode(address: string, ip: string, options: { replacePrevious?: boolean } = {}) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const magicToken = newToken();
  await db.transaction(async (tx) => {
    if (options.replacePrevious ?? true) {
      await tx
        .update(loginCodes)
        .set({ usedAt: now() })
        .where(and(eq(loginCodes.email, address), isNull(loginCodes.usedAt)));
    }
    await tx.insert(loginCodes).values({
      email: address,
      codeHash: codeHash(address, code),
      tokenHash: sha256Hex(magicToken),
      expiresAt: new Date(now().getTime() + CODE_TTL_MS),
      ip,
    });
  });
  return { code, magicToken };
}

/**
 * Demo mode only: tickets a code for a demo account and returns it so the login page can fill it in.
 * No mail is sent, and the resend cooldown and request rate limits do not apply. Returns null (and
 * writes nothing) when demo mode is off, the address is not a demo account, or that account is not
 * seeded or cannot sign in, so the caller falls back to the normal flow.
 */
export async function requestDemoLoginCode(email: string, ip: string): Promise<string | null> {
  const address = normalize(email);
  if (!isDemoLogin(address)) return null;
  if (!(await findLoginUserByEmail(address))) return null;
  const { code } = await ticketLoginCode(address, ip, { replacePrevious: false });
  return code;
}

async function inResendCooldown(email: string): Promise<boolean> {
  const [latest] = await db
    .select({ createdAt: loginCodes.createdAt })
    .from(loginCodes)
    .where(eq(loginCodes.email, normalize(email)))
    .orderBy(desc(loginCodes.createdAt))
    .limit(1);
  return Boolean(latest) && now().getTime() - (latest?.createdAt.getTime() ?? 0) < RESEND_COOLDOWN_MS;
}

/** A new code invalidates older ones, but no more than one per minute. */
export async function assertResendCooldown(email: string): Promise<void> {
  if (await inResendCooldown(email)) throw new RateLimitError();
}

export async function verifyLoginCode(email: string, code: string, ip: string): Promise<LoginResult> {
  const address = normalize(email);
  // Demo accounts are shared by everyone using the demo, so one IP must not exhaust the budget.
  const demo = isDemoLogin(address);
  if (!demo) await checkRateLimit(`verify:ip:${ip}`, 10, 15 * 60 * 1000);
  if (!/^\d{6}$/.test(code)) return INVALID;

  // Normally only the newest code counts. Demo sign-in may have several live codes at once (see
  // ticketLoginCode), so it looks the submitted code up directly instead.
  const [row] = await db
    .select()
    .from(loginCodes)
    .where(
      and(
        eq(loginCodes.email, address),
        isNull(loginCodes.usedAt),
        gt(loginCodes.expiresAt, now()),
        ...(demo ? [eq(loginCodes.codeHash, codeHash(address, code))] : []),
      ),
    )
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

  const consumed = await db
    .update(loginCodes)
    .set({ usedAt: now() })
    .where(and(eq(loginCodes.id, row.id), isNull(loginCodes.usedAt)))
    .returning({ id: loginCodes.id });
  if (consumed.length === 0) return INVALID;

  return { ok: true, userId: user.id, mfaPending: user.totpEnabled };
}
