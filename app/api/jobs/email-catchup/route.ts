import { authorizedJob } from "@/lib/jobs/authorize";
import { jobRequestId, withJobRequestId } from "@/lib/jobs/correlation";
import { logger } from "@/lib/logger";
import { queueNotificationEmails } from "@/lib/notifications/bus";

/**
 * Serverless sweep for pending notification emails (JOB_DISPATCH=sweep):
 * replays rows the worker catch-up pass would send, directly over SMTP.
 * The standalone worker remains the primary path in boss mode.
 */
async function run(request: Request, requestId: string) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const handled = await queueNotificationEmails();
    return Response.json({ handled });
  } catch (error) {
    logger.error({ err: error, requestId }, "email catch-up job failed");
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
