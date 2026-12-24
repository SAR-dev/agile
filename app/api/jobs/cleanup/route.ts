import { authorizedJob } from "@/lib/jobs/authorize";
import { runCleanup, runFeedbackPhotoCleanup, runOrphanAttachmentCleanup } from "@/lib/jobs/cleanup";
import { jobRequestId, withJobRequestId } from "@/lib/jobs/correlation";
import { logger } from "@/lib/logger";

/** Daily housekeeping ported from the standalone worker: expired rows + orphaned objects. */
async function run(request: Request, requestId: string) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const expired = await runCleanup();
    const orphans = await runOrphanAttachmentCleanup();
    const feedback = await runFeedbackPhotoCleanup();
    return Response.json({ ...expired, ...orphans, ...feedback });
  } catch (error) {
    logger.error({ err: error, requestId }, "cleanup job failed");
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
