import { safeEqualHex, sha256Hex } from "@/lib/auth/crypto";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { runCycleAutomation } from "@/lib/sprints/cycle";

/** The standalone worker calls this through a shared secret; it is not a user-facing API. */
function authorized(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return safeEqualHex(sha256Hex(token), sha256Hex(env.AUTH_SECRET));
}

export async function POST(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await runCycleAutomation();
    return Response.json(result);
  } catch (error) {
    logger.error({ err: error }, "sprint cycle automation failed");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
}
