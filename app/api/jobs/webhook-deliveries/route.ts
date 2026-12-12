import { authorizedJob } from "@/lib/jobs/authorize";
import { logger } from "@/lib/logger";
import { deliverDueWebhooks } from "@/lib/webhooks/deliver";

/**
 * Serverless sweep for pending outbound webhook deliveries
 * (JOB_DISPATCH=sweep): attempts the oldest due rows with the same
 * ledger/retry semantics as deliverById. Bounded per run.
 */
async function run(request: Request) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await deliverDueWebhooks();
    return Response.json(result);
  } catch (error) {
    logger.error({ err: error }, "webhook delivery sweep failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return run(request);
}

export async function GET(request: Request) {
  return run(request);
}
