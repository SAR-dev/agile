import { safeEqualHex, sha256Hex } from "@/lib/auth/crypto";
import { env } from "@/lib/env";

/**
 * Shared-secret authorization for /api/jobs/* internal routes. The standalone
 * worker sends AUTH_SECRET; Vercel Cron sends CRON_SECRET (when configured).
 * Either secret authorizes — both are server-side only.
 */
export function authorizedJob(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return false;
  const hash = sha256Hex(token);
  if (safeEqualHex(hash, sha256Hex(env.AUTH_SECRET))) return true;
  return Boolean(env.CRON_SECRET) && safeEqualHex(hash, sha256Hex(env.CRON_SECRET ?? ""));
}
