import { env } from "@/lib/env";
import { sendJob } from "@/lib/jobs/boss";
import { logger } from "@/lib/logger";

/**
 * Queues a `git.backfill` job for the worker. In sweep mode there is no
 * queue to wake: the /api/jobs/git-backfill cron route runs the same
 * service when called, and the settings action falls back to running it
 * inline so the button still works.
 */
export async function enqueueBackfill(connectionId: string): Promise<boolean> {
  if (env.JOB_DISPATCH === "sweep") return false;
  try {
    const options = { retryLimit: 2, retryDelay: 60, retryBackoff: true, expireInSeconds: 600 };
    return (await sendJob("git.backfill", { connectionId }, options, "standard")) !== null;
  } catch (error) {
    logger.error({ err: error, connectionId }, "could not queue git backfill");
    return false;
  }
}
