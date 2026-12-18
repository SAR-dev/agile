import { z } from "zod";
import { localeFromRequest } from "@/i18n/request-locale";
import { requestDemoLoginCode, requestLoginCode } from "@/lib/auth/codes";
import { authError, clientIp, GENERIC_CODE_MESSAGE, jsonOk, originGuard, parseBody } from "@/lib/auth/http";
import { RateLimitError } from "@/lib/errors";
import { logger } from "@/lib/logger";

const schema = z.object({ email: z.email() });

/** The response never reveals whether the address exists, including on failure. */
export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const body = await parseBody(request, schema);
  let demoCode: string | null = null;
  if (body.ok) {
    try {
      // Demo mode: a demo account gets its code back in the response (and no email); anything else,
      // or demo mode off, takes the normal path and the same generic answer.
      demoCode = await requestDemoLoginCode(body.data.email, clientIp(request));
      if (!demoCode) await requestLoginCode(body.data.email, clientIp(request), localeFromRequest(request));
    } catch (error) {
      // A rate limit is safe to surface (it is checked before the user lookup,
      // keyed on the email the client itself sent) and the client needs it to
      // explain the failure; any other error stays generic.
      if (error instanceof RateLimitError) return authError(error);
      logger.error({ err: error }, "login code request failed");
    }
  }
  const data = demoCode ? { message: GENERIC_CODE_MESSAGE, demoCode } : { message: GENERIC_CODE_MESSAGE };
  return jsonOk({ ...data, data }, 200);
}
