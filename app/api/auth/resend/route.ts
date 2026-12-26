import { z } from "zod";
import { localeFromRequest } from "@/i18n/request-locale";
import { assertResendCooldown, requestLoginCode } from "@/lib/auth/codes";
import { clientIp, GENERIC_CODE_MESSAGE, ipRateLimitGuard, jsonOk, originGuard, parseBody } from "@/lib/auth/http";
import { logger } from "@/lib/logger";

const schema = z.object({ email: z.email() });

/**
 * A new code invalidates earlier ones. The 60s cooldown is pre-checked here
 * (and silently enforced again inside requestLoginCode) so a resend during
 * the window is a generic no-op rather than a fresh code.
 */
export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const ip = clientIp(request);
  const limited = await ipRateLimitGuard("code:resend", request, 10, 60 * 60 * 1000);
  if (limited) return limited;

  const body = await parseBody(request, schema);
  if (body.ok) {
    try {
      await assertResendCooldown(body.data.email);
      await requestLoginCode(body.data.email, ip, localeFromRequest(request));
    } catch (error) {
      logger.error({ err: error }, "resend request failed");
    }
  }
  const data = { message: GENERIC_CODE_MESSAGE };
  return jsonOk({ ...data, data }, 200);
}
