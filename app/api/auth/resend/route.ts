import { z } from "zod";
import { assertResendCooldown, requestLoginCode } from "@/lib/auth/codes";
import { clientIp, GENERIC_CODE_MESSAGE, jsonOk, originGuard, parseBody } from "@/lib/auth/http";
import { logger } from "@/lib/logger";

const schema = z.object({ email: z.email() });

/** A new code invalidates earlier ones; the 60s cooldown lives in requestLoginCode. */
export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const body = await parseBody(request, schema);
  if (body.ok) {
    try {
      await assertResendCooldown(body.data.email);
      await requestLoginCode(body.data.email, clientIp(request));
    } catch (error) {
      logger.error({ err: error }, "resend request failed");
    }
  }
  const data = { message: GENERIC_CODE_MESSAGE };
  return jsonOk({ ...data, data }, 200);
}
