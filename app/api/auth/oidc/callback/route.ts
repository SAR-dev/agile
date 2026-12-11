import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { safeEqualHex, sha256Hex } from "@/lib/auth/crypto";
import { clientIp, sessionFor, userAgent } from "@/lib/auth/http";
import { completeOidcLogin, OidcError, oidcConfig } from "@/lib/auth/oidc";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { safeNext } from "@/lib/auth/redirect";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { RateLimitError } from "@/lib/errors";

const FAILURE = "/login?error=oidc_failed";
const LINK_FAILURE = "/account/security?error=oidc_failed";
const FLOW_COOKIES = ["oidc_state", "oidc_nonce", "oidc_link", "oidc_next"] as const;

function redirectTo(path: string): NextResponse {
  return NextResponse.redirect(new URL(path, env.APP_URL));
}

/**
 * SSO callback: validates state, exchanges the code, verifies the ID token,
 * then either links the provider identity to the signed-in account (`?link=1`
 * flow) or signs the matched/provisioned user in. A first-time verified email
 * provisions a user with no memberships (invite-only access is unchanged);
 * TOTP-enrolled users land on the pending-session 2FA step like email login.
 */
export async function GET(request: Request) {
  const config = oidcConfig();
  if (!config) return redirectTo(FAILURE);
  const store = await cookies();
  const link = store.get("oidc_link")?.value === "1";
  const failPath = link ? LINK_FAILURE : FAILURE;
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expectedState = store.get("oidc_state")?.value;
  const nonce = store.get("oidc_nonce")?.value;
  const next = safeNext(store.get("oidc_next")?.value);
  for (const name of FLOW_COOKIES) store.delete(name);

  if (!code || !state || !expectedState || !nonce || !safeEqualHex(sha256Hex(state), sha256Hex(expectedState))) return redirectTo(failPath);
  try {
    await checkRateLimit(`oidc:callback:${clientIp(request)}`, 10, 15 * 60_000);
  } catch (error) {
    if (error instanceof RateLimitError) return redirectTo(failPath);
    throw error;
  }

  let claims: Awaited<ReturnType<typeof completeOidcLogin>>;
  try {
    claims = await completeOidcLogin(code, nonce);
  } catch (error) {
    if (error instanceof OidcError) return redirectTo(failPath);
    throw error;
  }
  if (!claims.email || !claims.emailVerified) return redirectTo(failPath);

  if (link) {
    const session = await sessionFor("verified");
    if (!session) return redirectTo("/login?next=/account/security");
    const [me] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
    if (!me || me.deactivatedAt || me.email.toLowerCase() !== claims.email) return redirectTo(LINK_FAILURE);
    const [bySubject] = await db.select({ id: users.id }).from(users).where(eq(users.oidcSubject, claims.sub)).limit(1);
    if (bySubject && bySubject.id !== me.id) return redirectTo(LINK_FAILURE);
    await db.update(users).set({ oidcSubject: claims.sub }).where(eq(users.id, me.id));
    return redirectTo("/account/security");
  }

  let [user] = await db.select().from(users).where(eq(users.oidcSubject, claims.sub)).limit(1);
  if (!user) {
    const [byEmail] = await db.select().from(users).where(eq(users.email, claims.email)).limit(1);
    if (byEmail?.oidcSubject && byEmail.oidcSubject !== claims.sub) return redirectTo(FAILURE);
    if (byEmail) {
      await db.update(users).set({ oidcSubject: claims.sub }).where(eq(users.id, byEmail.id));
      user = byEmail;
    } else {
      const name = claims.name?.trim().slice(0, 80) || claims.email.split("@")[0] || "User";
      const [created] = await db.insert(users).values({ email: claims.email, name, oidcSubject: claims.sub }).returning();
      if (!created) return redirectTo(FAILURE);
      user = created;
    }
  }
  if (!user || user.deactivatedAt) return redirectTo(FAILURE);

  const { token } = await createSession(user.id, {
    ip: clientIp(request),
    userAgent: userAgent(request),
    mfaPending: user.totpEnabled,
  });
  await setSessionCookie(token);
  return redirectTo(user.totpEnabled ? "/login/2fa" : (next ?? "/w"));
}
