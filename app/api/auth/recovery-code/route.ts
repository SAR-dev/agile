import { z } from "zod";
import { authError, jsonFail, jsonOk, originGuard, parseBody, rateLimitGuard, sessionFor } from "@/lib/auth/http";
import { completeMfa, setSessionCookie } from "@/lib/auth/session";
import { verifyRecoveryCode } from "@/lib/auth/totp";
import { syncThemeCookieForUser } from "@/lib/theme/server";

const schema = z.object({ code: z.string().trim().min(10).max(20) });
const BAD = "That code wasn't valid. Try again.";

export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const session = await sessionFor("pending");
  if (!session) return jsonFail("unauthorized", "Two-factor verification is required", 401);
  const limited = await rateLimitGuard(`2fa:recovery:${session.id}`, 10, 15 * 60 * 1000);
  if (limited) return limited;

  const body = await parseBody(request, schema);
  if (!body.ok) return jsonFail("validation", BAD);

  try {
    await verifyRecoveryCode(session.userId, body.data.code);
    const token = await completeMfa(session.id, session.userId);
    await setSessionCookie(token);
    await syncThemeCookieForUser(session.userId);
    return jsonOk({ ok: true });
  } catch (error) {
    return authError(error);
  }
}
