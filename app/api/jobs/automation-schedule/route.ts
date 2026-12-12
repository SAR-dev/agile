import { safeEqualHex, sha256Hex } from "@/lib/auth/crypto";
import { scanScheduledRules } from "@/lib/automations/schedule";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

/** The standalone worker calls this hourly through a shared secret; it is not a user-facing API. */
function authorized(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return safeEqualHex(sha256Hex(token), sha256Hex(env.AUTH_SECRET));
}

export async function POST(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await scanScheduledRules();
    return Response.json(result);
  } catch (error) {
    logger.error({ err: error }, "automation schedule scan failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}
