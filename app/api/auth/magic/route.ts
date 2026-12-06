import { NextResponse } from "next/server";
import { verifyMagicToken } from "@/lib/auth/codes";
import { clientIp } from "@/lib/auth/http";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

/** The token is the only secret in the URL; failures redirect without revealing why. */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  const login = new URL("/login", env.APP_URL);
  if (!token) return NextResponse.redirect(login);

  try {
    const result = await verifyMagicToken(token, clientIp(request));
    if (!result.ok) return NextResponse.redirect(login);
    const { token: sessionToken } = await createSession(result.userId, {
      ip: clientIp(request),
      mfaPending: result.mfaPending,
    });
    await setSessionCookie(sessionToken);
    const destination = new URL(result.mfaPending ? "/login/2fa" : "/w", env.APP_URL);
    return NextResponse.redirect(destination);
  } catch (error) {
    logger.error({ err: error }, "magic link failed");
    return NextResponse.redirect(login);
  }
}
