import { z } from "zod";
import { authError, jsonFail, jsonOk, originGuard, parseBody, secondFactorIpGuard, sessionFor } from "@/lib/auth/http";
import { completeMfa, setSessionCookie } from "@/lib/auth/session";
import { limitSecondFactor, verifyRecoveryCode } from "@/lib/auth/totp";
import { findUserById } from "@/lib/auth/user";
import { homePathForUser } from "@/lib/navigation/last-visited";
import { syncThemeCookieForUser } from "@/lib/theme/server";

const schema = z.object({ code: z.string().trim().min(10).max(20) });
const BAD = "That code wasn't valid. Try again.";

export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const session = await sessionFor("pending");
  if (!session) return jsonFail("unauthorized", "Two-factor verification is required", 401);
  const limited = await secondFactorIpGuard(request);
  if (limited) return limited;

  const body = await parseBody(request, schema);
  if (!body.ok) return jsonFail("validation", BAD);

  try {
    await limitSecondFactor(session.userId, "recovery");
    await verifyRecoveryCode(session.userId, body.data.code);
    const token = await completeMfa(session.id, session.userId);
    await setSessionCookie(token);
    await syncThemeCookieForUser(session.userId);
    const user = await findUserById(session.userId);
    const homePath = await homePathForUser(session.userId, user?.systemRole === "admin" ? "admin" : "user");
    return jsonOk({ ok: true, data: { homePath } });
  } catch (error) {
    return authError(error);
  }
}
