import { NextResponse } from "next/server";
import { newToken } from "@/lib/auth/crypto";
import { clientIp, sessionFor } from "@/lib/auth/http";
import { buildAuthorizationUrl, discoverOidc, OidcError, oidcConfig } from "@/lib/auth/oidc";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { safeNext } from "@/lib/auth/redirect";
import { env } from "@/lib/env";
import { RateLimitError } from "@/lib/errors";

const FAILURE = "/login?error=oidc_failed";

function redirectTo(path: string): NextResponse {
  return NextResponse.redirect(new URL(path, env.APP_URL));
}

/** Starts the SSO flow (or account linking with `?link=1` for a signed-in user). */
export async function GET(request: Request) {
  const config = oidcConfig();
  if (!config) return redirectTo(FAILURE);
  const url = new URL(request.url);
  const link = url.searchParams.get("link") === "1";
  if (link) {
    const session = await sessionFor("verified");
    if (!session) return redirectTo("/login?next=/account/security");
  }
  try {
    await checkRateLimit(`oidc:login:${clientIp(request)}`, 20, 15 * 60_000);
  } catch (error) {
    if (error instanceof RateLimitError) return redirectTo(FAILURE);
    throw error;
  }

  let authorizationUrl: string;
  try {
    const state = newToken();
    const nonce = newToken();
    const doc = await discoverOidc(config);
    authorizationUrl = buildAuthorizationUrl(doc, config, state, nonce);
    const response = NextResponse.redirect(authorizationUrl);
    const cookieOptions = {
      httpOnly: true,
      sameSite: "lax" as const,
      path: "/api/auth/oidc",
      maxAge: 600,
      secure: env.APP_URL.startsWith("https://"),
    };
    response.cookies.set("oidc_state", state, cookieOptions);
    response.cookies.set("oidc_nonce", nonce, cookieOptions);
    if (link) response.cookies.set("oidc_link", "1", cookieOptions);
    else response.cookies.delete("oidc_link");
    const next = safeNext(url.searchParams.get("next") ?? undefined);
    if (next) response.cookies.set("oidc_next", next, cookieOptions);
    else response.cookies.delete("oidc_next");
    return response;
  } catch (error) {
    if (error instanceof OidcError) return redirectTo(FAILURE);
    throw error;
  }
}
