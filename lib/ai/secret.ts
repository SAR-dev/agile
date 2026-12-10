import { decryptWithKey, encryptWithKey } from "@/lib/crypto/secret-box";
import { DEV_AI_ENC_KEY, env } from "@/lib/env";
import { ValidationError } from "@/lib/errors";

/** A ciphertext is bound to its workspace, so a row copied to another workspace fails to decrypt. */
function aad(workspaceId: string): string {
  return `workspace:${workspaceId}`;
}

export function encryptAiKey(plain: string, workspaceId: string): string {
  if (env.NODE_ENV === "production" && env.AI_ENC_KEY === DEV_AI_ENC_KEY) {
    throw new ValidationError("AI key encryption is not configured on this server");
  }
  return encryptWithKey(plain, env.AI_ENC_KEY, aad(workspaceId));
}

export function decryptAiKey(stored: string, workspaceId: string): string {
  try {
    return decryptWithKey(stored, env.AI_ENC_KEY, aad(workspaceId));
  } catch {
    throw new ValidationError("The stored AI key cannot be decrypted. Enter it again.");
  }
}
