import { scanScheduledRules } from "@/lib/automations/schedule";
import { authorizedJob } from "@/lib/jobs/authorize";
import { jobRequestId, withJobRequestId } from "@/lib/jobs/correlation";
import { logger } from "@/lib/logger";

/** The standalone worker calls this hourly through a shared secret; Vercel Cron calls GET. Not user-facing. */
async function run(request: Request, requestId: string) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await scanScheduledRules();
    return Response.json(result);
  } catch (error) {
    logger.error({ err: error, requestId }, "automation schedule scan failed");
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
