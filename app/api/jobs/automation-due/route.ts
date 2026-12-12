import { scanDueDateRules } from "@/lib/automations/due-scan";
import { scanDueAlerts } from "@/lib/feeds/due-alerts";
import { authorizedJob } from "@/lib/jobs/authorize";
import { logger } from "@/lib/logger";
import { scanStalePageAlerts } from "@/lib/wiki/stale";

/** The standalone worker calls this through a shared secret; Vercel Cron calls GET. Not user-facing. */
async function run(request: Request) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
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

export async function POST(request: Request) {
  return run(request);
}

export async function GET(request: Request) {
  return run(request);
}
