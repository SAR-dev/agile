import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyMagicToken } from "@/lib/auth/codes";
import { clientIp, jsonFail, jsonOk, originGuard, parseBody } from "@/lib/auth/http";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { findUserById } from "@/lib/auth/user";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { homePathForUser } from "@/lib/navigation/last-visited";
import { syncThemeCookieForUser } from "@/lib/theme/server";

const schema = z.object({ token: z.string().min(1) });

/**
 * Magic links land on the confirmation page (`/auth/magic/<token>`), which
 * exchanges the token via POST below. The legacy GET form (already-emailed
 * links) only redirects to that page — it never consumes the token, so
 * mail scanners/prefetchers that open links cannot burn it, and a bare
 * GET cannot be used for login CSRF. A token that cannot be used sends the
 * browser to a generic "link not valid" page without saying whether it
 * expired, was used or never existed.
 */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  if (!token) return NextResponse.redirect(new URL("/auth/magic/expired", env.APP_URL));
  return NextResponse.redirect(new URL(`/auth/magic/${encodeURIComponent(token)}`, env.APP_URL));
}

async function exchange(token: string, ip: string) {
  const result = await verifyMagicToken(token, ip);
  if (!result.ok) return null;
  const { token: sessionToken } = await createSession(result.userId, { ip, mfaPending: result.mfaPending });
  await setSessionCookie(sessionToken);
  await syncThemeCookieForUser(result.userId);
  if (result.mfaPending) return { mfaPending: true, homePath: null };
  const user = await findUserById(result.userId);
  return {
    mfaPending: false,
    homePath: await homePathForUser(result.userId, user?.systemRole === "admin" ? "admin" : "user"),
  };
}

/** Exchanges a magic token for a session. Origin-checked; the token is single-use. */
export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  // No-JS fallback: the confirmation page's form posts urlencoded and
  // expects a navigation, not JSON.
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    const token = form?.get("token");
    const invalid = new URL("/auth/magic/expired", env.APP_URL);
    if (typeof token !== "string" || !token) return NextResponse.redirect(invalid, 303);
    try {
      const exchanged = await exchange(token, clientIp(request));
      if (exchanged === null) return NextResponse.redirect(invalid, 303);
      return NextResponse.redirect(
        new URL(exchanged.mfaPending || !exchanged.homePath ? "/login/2fa" : exchanged.homePath, env.APP_URL),
        303,
      );
    } catch (error) {
      logger.error({ err: error }, "magic link exchange failed");
      return NextResponse.redirect(new URL("/login", env.APP_URL), 303);
    }
  }

  const body = await parseBody(request, schema);
  if (!body.ok) return jsonFail("validation", "That link is not valid.");

  try {
    const exchanged = await exchange(body.data.token, clientIp(request));
    if (exchanged === null) return jsonFail("unauthorized", "That link is not valid.", 401);
    return jsonOk(exchanged);
  } catch (error) {
    logger.error({ err: error }, "magic link exchange failed");
    return jsonFail("internal", "We could not sign you in. Please request a new code.");
  }
}
