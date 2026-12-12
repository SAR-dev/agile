import { scanScheduledRules } from "@/lib/automations/schedule";
import { authorizedJob } from "@/lib/jobs/authorize";
import { logger } from "@/lib/logger";

/** The standalone worker calls this hourly through a shared secret; Vercel Cron calls GET. Not user-facing. */
async function run(request: Request) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await scanScheduledRules();
    return Response.json(result);
  } catch (error) {
    logger.error({ err: error }, "automation schedule scan failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return run(request);
}

export async function GET(request: Request) {
  return run(request);
}
