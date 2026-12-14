import { authorizedJob } from "@/lib/jobs/authorize";
import { jobRequestId, withJobRequestId } from "@/lib/jobs/correlation";
import { logger } from "@/lib/logger";
import { deliverDueWebhooks } from "@/lib/webhooks/deliver";

/**
 * Serverless sweep for pending outbound webhook deliveries
 * (JOB_DISPATCH=sweep): attempts the oldest due rows with the same
 * ledger/retry semantics as deliverById. Bounded per run.
 */
async function run(request: Request, requestId: string) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await deliverDueWebhooks();
    return Response.json(result);
  } catch (error) {
    logger.error({ err: error, requestId }, "webhook delivery sweep failed");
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
