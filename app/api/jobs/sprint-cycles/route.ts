import { authorizedJob } from "@/lib/jobs/authorize";
import { logger } from "@/lib/logger";
import { runCycleAutomation } from "@/lib/sprints/cycle";

/** The standalone worker calls this through a shared secret; Vercel Cron calls GET. Not user-facing. */
async function run(request: Request) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await runCycleAutomation();
    return Response.json(result);
  } catch (error) {
    logger.error({ err: error }, "sprint cycle automation failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return run(request);
}

export async function GET(request: Request) {
  return run(request);
}
