import { z } from "zod";
import { type LoginResult, verifyLoginCode } from "@/lib/auth/codes";
import { clientIp, jsonFail, originGuard, parseBody, userAgent } from "@/lib/auth/http";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { findUserById } from "@/lib/auth/user";
import { RateLimitError, ValidationError } from "@/lib/errors";
import { homePathForUser } from "@/lib/navigation/last-visited";
import { syncThemeCookieForUser } from "@/lib/theme/server";

const schema = z.object({ email: z.email(), code: z.string().regex(/^\d{6}$/) });
const BAD = "That code is not valid or has expired.";

export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const body = await parseBody(request, schema);
  if (!body.ok) return jsonFail("invalid_code", BAD);

  let result: LoginResult;
  try {
    result = await verifyLoginCode(body.data.email, body.data.code, clientIp(request));
  } catch (error) {
    if (error instanceof RateLimitError) return jsonFail("rate_limited", error.message, 429);
    if (error instanceof ValidationError) return jsonFail("validation", error.message, 400);
    throw error;
  }
  if (!result.ok) return jsonFail("invalid_code", BAD);

  const mfaRequired = result.mfaPending;
  const { token } = await createSession(result.userId, { ip: clientIp(request), userAgent: userAgent(request), mfaPending: mfaRequired });
  await setSessionCookie(token);
  await syncThemeCookieForUser(result.userId);
  // Resolve the landing path only for a fully authenticated session; a pending
  // MFA session must not receive workspace or admin hints (F7).
  let homePath: string | null = null;
  if (!mfaRequired) {
    const user = await findUserById(result.userId);
    homePath = await homePathForUser(result.userId, user?.systemRole === "admin" ? "admin" : "user");
  }
  return Response.json({ ok: true, mfaRequired, data: { mfaRequired, homePath } });
}
