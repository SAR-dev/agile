import "server-only";

import { sendJob } from "@/lib/jobs/boss";

/** The pg-boss queue `worker.js` consumes (the name is restated there). */
export const VIDEO_QUEUE = "video.process";

/** Well above the 10 minute encode timeout: the job also downloads and uploads the file. */
const EXPIRE_IN_SECONDS = 30 * 60;

/**
 * Queue compression of one stored video. `stately` with a per-attachment
 * singleton key keeps at most one waiting and one running job per file.
 */
export async function enqueueVideoJob(attachmentId: string): Promise<void> {
  const jobId = await sendJob(
    VIDEO_QUEUE,
    { attachmentId },
    { singletonKey: attachmentId, retryLimit: 2, retryDelay: 60, expireInSeconds: EXPIRE_IN_SECONDS },
    "stately",
  );
  if (!jobId) throw new Error("video job was not queued");
}
