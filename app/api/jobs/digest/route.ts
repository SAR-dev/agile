import { z } from "zod";
import { authorizedJob } from "@/lib/jobs/authorize";
import { logger } from "@/lib/logger";
import { sendDailyDigests } from "@/lib/notifications/digest";

/** The standalone worker calls this through a shared secret; Vercel Cron calls GET. Not user-facing. */
const bodySchema = z.object({ at: z.iso.datetime().optional(), force: z.boolean().optional() });

async function run(at: Date | undefined, force: boolean) {
  try {
    return Response.json(await sendDailyDigests(at, { force }));
  } catch (error) {
    logger.error({ err: error }, "daily digest job failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Invalid input" }, { status: 400 });
  return run(parsed.data.at ? new Date(parsed.data.at) : undefined, parsed.data.force ?? false);
}

/** Vercel Cron (daily on Hobby): one forced run sends to every daily-digest user in a single tick. */
export async function GET(request: Request) {
  if (!authorizedJob(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return run(undefined, true);
}
