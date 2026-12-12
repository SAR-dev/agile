import { authorizedJob } from "@/lib/jobs/authorize";
import { logger } from "@/lib/logger";
import { queueNotificationEmails } from "@/lib/notifications/bus";

/**
 * Serverless sweep for pending notification emails (JOB_DISPATCH=sweep):
 * replays rows the worker catch-up pass would send, directly over SMTP.
 * The standalone worker remains the primary path in boss mode.
 */
async function run(request: Request) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const handled = await queueNotificationEmails();
    return Response.json({ handled });
  } catch (error) {
    logger.error({ err: error }, "email catch-up job failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return run(request);
}

export async function GET(request: Request) {
  return run(request);
}
