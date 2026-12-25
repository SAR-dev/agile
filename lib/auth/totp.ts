import { and, eq, isNull, sql } from "drizzle-orm";
import { authenticator } from "otplib";
import { authenticatorCheckWithWindow, authenticatorToken } from "otplib/core";
import { db } from "@/db/index";
import { recoveryCodes, users } from "@/db/schema/identity";
import { decryptSecret, encryptSecret, randomRecoveryCode, recoveryHash, safeEqualHex } from "@/lib/auth/crypto";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { completeMfa, revokeAllExcept } from "@/lib/auth/session";
import { findUserById } from "@/lib/auth/user";
import { env } from "@/lib/env";
import { ValidationError } from "@/lib/errors";
import { now } from "@/lib/time";

const STEP_MS = 30_000;
const BAD_CODE = "That code wasn't valid. Try again.";

/** otplib uses Date.now(); inject the shared clock so time rules stay testable. */
function options() {
  return { ...authenticator.allOptions(), epoch: now().getTime(), step: 30_000 / 1000, window: 1 };
}

/** Used by tests and by nothing that accepts user input. */
export function generateTotpCode(secret: string): string {
  return authenticatorToken(secret, options());
}

function deltaFor(code: string, secret: string): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  return authenticatorCheckWithWindow(code, secret, options());
}

function stepFor(delta: number): number {
  return Math.floor(now().getTime() / STEP_MS) + delta;
}

async function consumeStep(userId: string, step: number): Promise<boolean> {
  const updated = await db
    .update(users)
    .set({ totpLastUsedStep: step })
    .where(and(eq(users.id, userId), sql`(${users.totpLastUsedStep} is null or ${users.totpLastUsedStep} < ${step})`))
    .returning({ id: users.id });
  return updated.length > 0;
}

async function insertRecoveryCodes(userId: string): Promise<string[]> {
  const codes = Array.from({ length: 10 }, () => randomRecoveryCode());
  await db.transaction(async (tx) => {
    await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
    await tx.insert(recoveryCodes).values(codes.map((code) => ({ userId, codeHash: recoveryHash(userId, code) })));
  });
  return codes;
}

/**
 * Stores an encrypted secret but does not enable 2FA until a code is
 * confirmed. Re-running setup while 2FA is already enabled requires a
 * fresh code from the CURRENT secret, so a hijacked session cannot
 * silently replace the second factor.
 */
export async function setupTotp(userId: string, currentCode?: string): Promise<{ secret: string; otpauthUri: string }> {
  const user = await findUserById(userId);
  if (!user || user.deactivatedAt) throw new ValidationError("User not found");
  if (user.totpEnabled) {
    if (!user.totpSecretEnc || !currentCode) throw new ValidationError(BAD_CODE);
    const delta = deltaFor(currentCode, decryptSecret(user.totpSecretEnc));
    if (delta === null || !(await consumeStep(userId, stepFor(delta)))) throw new ValidationError(BAD_CODE);
  }
  const secret = authenticator.generateSecret();
  await db
    .update(users)
    .set({ totpSecretEnc: encryptSecret(secret) })
    .where(eq(users.id, userId));
  return { secret, otpauthUri: authenticator.keyuri(user.email, env.APP_NAME ?? "Agile", secret) };
}

/** Confirmation enables 2FA and returns the one-time recovery codes. */
export async function confirmTotp(userId: string, code: string, currentSessionId?: string): Promise<string[]> {
  const user = await findUserById(userId);
  if (!user || user.deactivatedAt || !user.totpSecretEnc) throw new ValidationError(BAD_CODE);
  const delta = deltaFor(code, decryptSecret(user.totpSecretEnc));
  if (delta === null) throw new ValidationError(BAD_CODE);
  const step = stepFor(delta);

  const enabled = await db
    .update(users)
    .set({ totpEnabled: true, totpLastUsedStep: step })
    .where(and(eq(users.id, userId), sql`(${users.totpLastUsedStep} is null or ${users.totpLastUsedStep} < ${step})`))
    .returning({ id: users.id });
  if (enabled.length === 0) throw new ValidationError(BAD_CODE);
  const codes = await insertRecoveryCodes(userId);
  // Enabling 2FA evicts every other session: older sessions predate the
  // second factor and must not keep working as fully-trusted sessions.
  if (currentSessionId) await revokeAllExcept(userId, currentSessionId);
  return codes;
}

/**
 * Attempts at the sign-in second factor. Keyed by account, never by session,
 * so signing in again does not buy more guesses. The daily cap is shared by
 * authenticator and recovery codes.
 */
export async function limitSecondFactor(userId: string, method: "totp" | "recovery"): Promise<void> {
  if (method === "totp") await checkRateLimit(`totp:${userId}`, 5, 5 * 60 * 1000);
  else await checkRateLimit(`2fa:recovery:${userId}`, 10, 15 * 60 * 1000);
  await checkRateLimit(`totp:day:${userId}`, 30, 24 * 60 * 60 * 1000);
}

/** Verifies the code, clears the pending flag and rotates the session token. Returns the new token. */
export async function verifyTotp(userId: string, code: string, sessionId: string): Promise<string> {
  await limitSecondFactor(userId, "totp");
  const user = await findUserById(userId);
  if (!user || user.deactivatedAt || !user.totpEnabled || !user.totpSecretEnc) throw new ValidationError(BAD_CODE);
  const delta = deltaFor(code, decryptSecret(user.totpSecretEnc));
  if (delta === null) throw new ValidationError(BAD_CODE);
  if (!(await consumeStep(userId, stepFor(delta)))) throw new ValidationError(BAD_CODE);
  return completeMfa(sessionId, userId);
}

/** An optional fresh code is required when a user regenerates codes from settings. */
export async function generateRecoveryCodes(userId: string, code?: string): Promise<string[]> {
  const user = await findUserById(userId);
  if (!user || user.deactivatedAt || !user.totpEnabled || !user.totpSecretEnc) {
    throw new ValidationError("Enable two-factor authentication first");
  }
  if (code !== undefined) {
    const delta = deltaFor(code, decryptSecret(user.totpSecretEnc));
    if (delta === null || !(await consumeStep(userId, stepFor(delta)))) throw new ValidationError(BAD_CODE);
  }
  return insertRecoveryCodes(userId);
}

export async function verifyRecoveryCode(userId: string, code: string): Promise<void> {
  const user = await findUserById(userId);
  if (!user || user.deactivatedAt || !user.totpEnabled) throw new ValidationError(BAD_CODE);
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z2-9]{10}$/.test(normalized)) throw new ValidationError(BAD_CODE);
  const hash = recoveryHash(userId, normalized);
  const [row] = await db
    .select()
    .from(recoveryCodes)
    .where(and(eq(recoveryCodes.userId, userId), eq(recoveryCodes.codeHash, hash), isNull(recoveryCodes.usedAt)))
    .limit(1);
  if (!row || !safeEqualHex(hash, row.codeHash)) throw new ValidationError(BAD_CODE);
  const used = await db
    .update(recoveryCodes)
    .set({ usedAt: now() })
    .where(and(eq(recoveryCodes.id, row.id), isNull(recoveryCodes.usedAt)))
    .returning({ id: recoveryCodes.id });
  if (used.length === 0) throw new ValidationError(BAD_CODE);
}

/** Requires a fresh code; revokes other sessions (the route then rotates this one). */
export async function disableTotp(userId: string, code: string, currentSessionId?: string): Promise<void> {
  const user = await findUserById(userId);
  if (!user || user.deactivatedAt || !user.totpEnabled || !user.totpSecretEnc) throw new ValidationError(BAD_CODE);
  const delta = deltaFor(code, decryptSecret(user.totpSecretEnc));
  if (delta === null) throw new ValidationError(BAD_CODE);
  if (!(await consumeStep(userId, stepFor(delta)))) throw new ValidationError(BAD_CODE);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ totpEnabled: false, totpSecretEnc: null, totpLastUsedStep: null }).where(eq(users.id, userId));
    await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
  });
  if (currentSessionId) await revokeAllExcept(userId, currentSessionId);
}
