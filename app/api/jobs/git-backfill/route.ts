import { backfillConnection } from "@/lib/integrations/backfill";
import { authorizedJob } from "@/lib/jobs/authorize";
import { jobRequestId, withJobRequestId } from "@/lib/jobs/correlation";
import { logger } from "@/lib/logger";

/** The standalone worker calls this for `git.backfill` jobs; not user-facing. */
async function run(request: Request, requestId: string) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => ({}))) as { connectionId?: unknown };
    if (typeof body.connectionId !== "string" || !body.connectionId) {
      return Response.json({ error: "connectionId required" }, { status: 400 });
    }
    const result = await backfillConnection(body.connectionId);
    // A non-2xx makes the worker fail the job, so pg-boss retries it (writes are idempotent).
    return Response.json(result, { status: result.failures > 0 ? 502 : 200 });
  } catch (error) {
    logger.error({ err: error, requestId }, "git backfill failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const requestId = jobRequestId(request);
  return withJobRequestId(requestId, await run(request, requestId));
}
