import { z } from "zod";
import { requestLoginCode } from "@/lib/auth/codes";
import { clientIp, GENERIC_CODE_MESSAGE, jsonOk, originGuard, parseBody } from "@/lib/auth/http";
import { logger } from "@/lib/logger";

const schema = z.object({ email: z.email() });

/** The response never reveals whether the address exists, including on failure. */
export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const body = await parseBody(request, schema);
  if (body.ok) {
    try {
      await requestLoginCode(body.data.email, clientIp(request));
    } catch (error) {
      logger.error({ err: error }, "login code request failed");
    }
  }
  const data = { message: GENERIC_CODE_MESSAGE };
  return jsonOk({ ...data, data }, 200);
}
