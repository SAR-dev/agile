import { z } from "zod";
import { authError, jsonFail, jsonOk, originGuard, parseBody, rateLimitGuard, sessionFor } from "@/lib/auth/http";
import { generateRecoveryCodes } from "@/lib/auth/totp";

const schema = z.object({ code: z.string().regex(/^\d{6}$/) });

/** Requires a fresh TOTP code; the old recovery set is invalidated. */
export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const session = await sessionFor("verified");
  if (!session) return jsonFail("unauthorized", "Sign in required", 401);
  const limited = await rateLimitGuard(`2fa:manage:${session.userId}`, 10, 15 * 60 * 1000);
  if (limited) return limited;

  const body = await parseBody(request, schema);
  if (!body.ok) return jsonFail("validation", "That code wasn't valid. Try again.");

  try {
    return jsonOk({ recoveryCodes: await generateRecoveryCodes(session.userId, body.data.code) });
  } catch (error) {
    return authError(error);
  }
}
