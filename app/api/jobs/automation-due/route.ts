import { scanDueDateRules } from "@/lib/automations/due-scan";
import { scanDueAlerts } from "@/lib/feeds/due-alerts";
import { authorizedJob } from "@/lib/jobs/authorize";
import { jobRequestId, withJobRequestId } from "@/lib/jobs/correlation";
import { logger } from "@/lib/logger";
import { scanStalePageAlerts } from "@/lib/wiki/stale";

/** The standalone worker calls this through a shared secret; Vercel Cron calls GET. Not user-facing. */
async function run(request: Request, requestId: string) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await scanDueDateRules();
    const alerts = await scanDueAlerts();
    const stale = await scanStalePageAlerts();
    return Response.json({ ...result, alerted: alerts.alerted, staleNotified: stale.notified });
  } catch (error) {
    logger.error({ err: error, requestId }, "automation due-date scan failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const requestId = jobRequestId(request);
  return withJobRequestId(requestId, await run(request, requestId));
}

export async function GET(request: Request) {
  const requestId = jobRequestId(request);
  return withJobRequestId(requestId, await run(request, requestId));
}
