import { z } from "zod";
import { authError, jsonFail, jsonOk, originGuard, parseBody, rateLimitGuard, sessionFor } from "@/lib/auth/http";
import { rotateSession, setSessionCookie } from "@/lib/auth/session";
import { confirmTotp } from "@/lib/auth/totp";
import { syncThemeCookieForUser } from "@/lib/theme/server";

const schema = z.object({ code: z.string().regex(/^\d{6}$/) });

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
    const recoveryCodes = await confirmTotp(session.userId, body.data.code, session.id);
    // Rotate this session too (F9): the cookie predates 2FA and must be replaced.
    const { token } = await rotateSession(session.id);
    await setSessionCookie(token);
    await syncThemeCookieForUser(session.userId);
    return jsonOk({ recoveryCodes });
  } catch (error) {
    return authError(error);
  }
}
