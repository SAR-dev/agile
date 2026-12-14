import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * AES-256-GCM with a SHA-256-derived key, in the compact `iv.tag.ciphertext`
 * base64url format shared by TOTP secrets and workspace AI keys. The optional
 * AAD binds a ciphertext to its owner (for AI keys, the workspace id).
 */
export function encryptWithKey(plain: string, keyMaterial: string, aad?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(keyMaterial), iv);
  if (aad) cipher.setAAD(Buffer.from(aad, "utf8"));
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function decryptWithKey(stored: string, keyMaterial: string, aad?: string): string {
  const parts = stored.split(".");
  if (parts.length !== 3) throw new Error("Invalid encrypted secret");
  const decipher = createDecipheriv("aes-256-gcm", deriveKey(keyMaterial), Buffer.from(parts[0] ?? "", "base64url"));
  if (aad) decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(Buffer.from(parts[1] ?? "", "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(parts[2] ?? "", "base64url")), decipher.final()]).toString("utf8");
}

function deriveKey(keyMaterial: string): Buffer {
  return createHash("sha256").update(keyMaterial).digest();
}
