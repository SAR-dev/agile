import { authorizedJob } from "@/lib/jobs/authorize";
import { runCleanup, runOrphanAttachmentCleanup } from "@/lib/jobs/cleanup";
import { logger } from "@/lib/logger";

/** Daily housekeeping ported from the standalone worker: expired rows + orphaned objects. */
async function run(request: Request) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const expired = await runCleanup();
    const orphans = await runOrphanAttachmentCleanup();
    return Response.json({ ...expired, ...orphans });
  } catch (error) {
    logger.error({ err: error }, "cleanup job failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return run(request);
}

export async function GET(request: Request) {
  return run(request);
}
