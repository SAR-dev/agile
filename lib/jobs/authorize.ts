import { safeEqualHex, sha256Hex } from "@/lib/auth/crypto";
import { jobSecret } from "@/lib/env";

/**
 * Shared-secret authorization for /api/jobs/* internal routes. The standalone
 * worker sends JOB_SECRET; Vercel Cron sends CRON_SECRET, which is accepted
 * as a fallback when JOB_SECRET is unset (both are server-side only).
 *
 * AUTH_SECRET is deliberately NOT accepted here: it HMACs login codes and
 * recovery hashes, and must not double as a bearer token that workers,
 * proxies and logs may see. When no job secret is configured every request
 * is rejected (fail closed).
 */
export function authorizedJob(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token || !jobSecret) return false;
  return safeEqualHex(sha256Hex(token), sha256Hex(jobSecret));
}
