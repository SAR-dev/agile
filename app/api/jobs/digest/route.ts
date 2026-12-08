import { z } from "zod";
import { safeEqualHex, sha256Hex } from "@/lib/auth/crypto";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { sendDailyDigests } from "@/lib/notifications/digest";

/** The standalone worker calls this through a shared secret; it is not a user-facing API. */
const bodySchema = z.object({ at: z.iso.datetime().optional() });

function authorized(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return safeEqualHex(sha256Hex(token), sha256Hex(env.AUTH_SECRET));
}

export async function POST(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Invalid input" }, { status: 400 });

  try {
    const result = await sendDailyDigests(parsed.data.at ? new Date(parsed.data.at) : undefined);
    return Response.json(result);
  } catch (error) {
    logger.error({ err: error }, "daily digest job failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}
