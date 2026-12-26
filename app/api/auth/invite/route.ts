import { z } from "zod";
import { sha256Hex } from "@/lib/auth/crypto";
import { authError, ipRateLimitGuard, jsonFail, jsonOk, originGuard, parseBody, rateLimitGuard, sessionFor } from "@/lib/auth/http";
import { acceptInvite, SignInRequiredError } from "@/lib/auth/invites";
import { setSessionCookie } from "@/lib/auth/session";
import { syncThemeCookieForUser } from "@/lib/theme/server";

const schema = z.object({
  token: z.string().min(1),
  // Ignored for a signed-in account; acceptInvite requires it for a new one.
  name: z.string().trim().max(80).default(""),
});

export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;
  const limited = await ipRateLimitGuard("invite-accept", request, 10, 15 * 60_000);
  if (limited) return limited;

  const body = await parseBody(request, schema);
  if (!body.ok) return jsonFail("validation", "Enter your name (1-80 characters).");

  // Holds even when the client address is unknown.
  const tokenLimited = await rateLimitGuard(`invite-accept:token:${sha256Hex(body.data.token)}`, 10, 15 * 60_000);
  if (tokenLimited) return tokenLimited;

  try {
    // Only a verified session counts: a pending (pre-2FA) one is not signed in.
    const session = await sessionFor("verified");
    const result = await acceptInvite(body.data.token, body.data.name, session?.userId);
    if (result.sessionToken) {
      await setSessionCookie(result.sessionToken);
      await syncThemeCookieForUser(result.userId);
    }
    return jsonOk({ userId: result.userId, workspaceId: result.workspaceId });
  } catch (error) {
    if (error instanceof SignInRequiredError) return jsonFail("sign_in_required", error.message, 403);
    return authError(error);
  }
}
