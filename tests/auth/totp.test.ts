import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { recoveryCodes, sessions, users } from "@/db/schema/identity";
import {
  confirmTotp,
  disableTotp,
  generateRecoveryCodes,
  generateTotpCode,
  setupTotp,
  verifyRecoveryCode,
  verifyTotp,
} from "@/lib/auth/totp";
import { RateLimitError, ValidationError } from "@/lib/errors";
import { setNow } from "@/lib/time";
import { createActiveUser, insertRecoveryCode, insertSession, resetAuthDb } from "./helpers";

describe("TOTP and recovery codes", () => {
  let base: Date;

  beforeEach(async () => {
    await resetAuthDb();
    base = new Date();
    setNow(base);
  });

  afterEach(() => setNow(null));

  it("stores the secret encrypted and enables 2FA only after confirmation", async () => {
    const { user } = await createActiveUser();
    const { secret, otpauthUri } = await setupTotp(user.id);
    const [before] = await db.select().from(users).where(eq(users.id, user.id));
    expect(before?.totpEnabled).toBe(false);
    expect(before?.totpSecretEnc).not.toBe(secret);
    expect(otpauthUri).toContain(secret);

    await expect(confirmTotp(user.id, "000000")).rejects.toBeInstanceOf(ValidationError);
    const codes = await confirmTotp(user.id, generateTotpCode(secret));
    expect(codes).toHaveLength(10);
    const [after] = await db.select().from(users).where(eq(users.id, user.id));
    expect(after?.totpEnabled).toBe(true);
    const stored = await db.select().from(recoveryCodes).where(eq(recoveryCodes.userId, user.id));
    expect(stored).toHaveLength(10);
    expect(stored.some((row) => codes.includes(row.codeHash))).toBe(false);
  });

  it("rejects a replayed TOTP step and clears mfaPending on success", async () => {
    const { user } = await createActiveUser();
    const { secret } = await setupTotp(user.id);
    await confirmTotp(user.id, generateTotpCode(secret));
    const pending = await insertSession(user.id, { mfaPending: true });

    setNow(new Date(base.getTime() + 30_000));
    const code = generateTotpCode(secret);
    await verifyTotp(user.id, code, pending.row.id);
    const [cleared] = await db.select().from(sessions).where(eq(sessions.id, pending.row.id));
    expect(cleared?.mfaPending).toBe(false);
    await expect(verifyTotp(user.id, code, pending.row.id)).rejects.toBeInstanceOf(ValidationError);
  });

  it("accepts each recovery code once", async () => {
    const { user } = await createActiveUser();
    await db.update(users).set({ totpEnabled: true }).where(eq(users.id, user.id));
    await insertRecoveryCode(user.id, "K7M2X9QWPA");
    await expect(verifyRecoveryCode(user.id, "k7m2x9qwpa")).resolves.toBeUndefined();
    await expect(verifyRecoveryCode(user.id, "K7M2X9QWPA")).rejects.toBeInstanceOf(ValidationError);
  });

  it("regenerating recovery codes invalidates the old set", async () => {
    const { user } = await createActiveUser();
    const { secret } = await setupTotp(user.id);
    const original = await confirmTotp(user.id, generateTotpCode(secret));
    const oldCode = original[0];
    if (!oldCode) throw new Error("missing recovery code");

    const fresh = await generateRecoveryCodes(user.id);
    expect(fresh).toHaveLength(10);
    expect(await db.select().from(recoveryCodes).where(eq(recoveryCodes.userId, user.id))).toHaveLength(10);
    await expect(verifyRecoveryCode(user.id, oldCode)).rejects.toBeInstanceOf(ValidationError);
  });

  it("disables 2FA with a fresh code and removes recovery codes", async () => {
    const { user } = await createActiveUser();
    const { secret } = await setupTotp(user.id);
    await confirmTotp(user.id, generateTotpCode(secret));

    setNow(new Date(base.getTime() + 60_000));
    await disableTotp(user.id, generateTotpCode(secret));
    const [after] = await db.select().from(users).where(eq(users.id, user.id));
    expect(after?.totpEnabled).toBe(false);
    expect(after?.totpSecretEnc).toBeNull();
    expect(await db.select().from(recoveryCodes).where(eq(recoveryCodes.userId, user.id))).toHaveLength(0);
  });

  it("rejects recovery-code and disable operations for a deactivated user", async () => {
    const { user } = await createActiveUser();
    const { secret } = await setupTotp(user.id);
    const codes = await confirmTotp(user.id, generateTotpCode(secret));
    const recoveryCode = codes[0];
    if (!recoveryCode) throw new Error("missing recovery code");
    await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, user.id));

    await expect(generateRecoveryCodes(user.id)).rejects.toBeInstanceOf(ValidationError);
    await expect(verifyRecoveryCode(user.id, recoveryCode)).rejects.toBeInstanceOf(ValidationError);
    setNow(new Date(base.getTime() + 60_000));
    await expect(disableTotp(user.id, generateTotpCode(secret))).rejects.toBeInstanceOf(ValidationError);

    const [after] = await db.select().from(users).where(eq(users.id, user.id));
    expect(after?.totpEnabled).toBe(true);
    expect(await db.select().from(recoveryCodes).where(eq(recoveryCodes.userId, user.id))).toHaveLength(10);
  });

  it("rate limits TOTP verification per session", async () => {
    const { user } = await createActiveUser();
    const { secret } = await setupTotp(user.id);
    await confirmTotp(user.id, generateTotpCode(secret));
    const pending = await insertSession(user.id, { mfaPending: true });

    for (let index = 0; index < 5; index += 1) {
      await expect(verifyTotp(user.id, "000000", pending.row.id)).rejects.toBeInstanceOf(ValidationError);
    }
    await expect(verifyTotp(user.id, generateTotpCode(secret), pending.row.id)).rejects.toBeInstanceOf(RateLimitError);
  });
});
