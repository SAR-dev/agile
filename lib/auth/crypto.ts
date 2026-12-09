import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { decryptWithKey, encryptWithKey } from "@/lib/crypto/secret-box";
import { env } from "@/lib/env";

/** High-entropy, URL-safe token for sessions, invites and magic links. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Six-digit codes are HMAC-bound to the email so a code cannot be replayed for another address. */
export function codeHash(email: string, code: string): string {
  return createHmac("sha256", env.AUTH_SECRET).update(`${email}:${code}`).digest("hex");
}

export function recoveryHash(userId: string, code: string): string {
  return createHmac("sha256", env.AUTH_SECRET).update(`recovery:${userId}:${code}`).digest("hex");
}

/** Constant-time comparison of two fixed-length hex hashes. */
export function safeEqualHex(left: string, right: string): boolean {
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

/** AES-256-GCM; the key is derived from TOTP_ENC_KEY so the configured key can be any length. */
export function encryptSecret(plain: string): string {
  return encryptWithKey(plain, env.TOTP_ENC_KEY);
}

export function decryptSecret(stored: string): string {
  return decryptWithKey(stored, env.TOTP_ENC_KEY);
}

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function randomRecoveryCode(): string {
  let code = "";
  for (let index = 0; index < 10; index += 1) code += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
  return code;
}
