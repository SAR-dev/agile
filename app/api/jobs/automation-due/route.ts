import { safeEqualHex, sha256Hex } from "@/lib/auth/crypto";
import { scanDueDateRules } from "@/lib/automations/due-scan";
import { env } from "@/lib/env";
import { scanDueAlerts } from "@/lib/feeds/due-alerts";
import { logger } from "@/lib/logger";
import { scanStalePageAlerts } from "@/lib/wiki/stale";

/** The standalone worker calls this through a shared secret; it is not a user-facing API. */
function authorized(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return safeEqualHex(sha256Hex(token), sha256Hex(env.AUTH_SECRET));
}

export async function POST(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await scanDueDateRules();
    const alerts = await scanDueAlerts();
    const stale = await scanStalePageAlerts();
    return Response.json({ ...result, alerted: alerts.alerted, staleNotified: stale.notified });
  } catch (error) {
    logger.error({ err: error }, "automation due-date scan failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}
