import { z } from "zod";
import { authError, jsonFail, jsonOk, originGuard, parseBody, rateLimitGuard, sessionFor } from "@/lib/auth/http";
import { setupTotp } from "@/lib/auth/totp";

export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const session = await sessionFor("verified");
  if (!session) return jsonFail("unauthorized", "Sign in required", 401);
  const limited = await rateLimitGuard(`2fa:setup:${session.userId}`, 10, 15 * 60 * 1000);
  if (limited) return limited;

  const body = await parseBody(
    request,
    z
      .object({
        code: z
          .string()
          .regex(/^\d{6}$/)
          .optional(),
      })
      .optional(),
  );
  if (!body.ok) return jsonFail("validation", "That code wasn't valid. Try again.");

  try {
    return jsonOk(await setupTotp(session.userId, body.data?.code));
  } catch (error) {
    return authError(error);
  }
}
