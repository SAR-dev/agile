import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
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

function encKey(): Buffer {
  return createHash("sha256").update(env.TOTP_ENC_KEY).digest();
}

/** AES-256-GCM; the key is derived from TOTP_ENC_KEY so the configured key can be any length. */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function decryptSecret(stored: string): string {
  const parts = stored.split(".");
  if (parts.length !== 3) throw new Error("Invalid encrypted secret");
  const decipher = createDecipheriv("aes-256-gcm", encKey(), Buffer.from(parts[0], "base64url"));
  decipher.setAuthTag(Buffer.from(parts[1], "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(parts[2], "base64url")), decipher.final()]).toString("utf8");
}

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function randomRecoveryCode(): string {
  let code = "";
  for (let index = 0; index < 10; index += 1) code += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
  return code;
}
