import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { safeEqualHex, sha256Hex } from "@/lib/auth/crypto";
import { clientIp, sessionFor, userAgent } from "@/lib/auth/http";
import { completeOidcLogin, OidcError, oidcConfig } from "@/lib/auth/oidc";
import { checkIpRateLimit } from "@/lib/auth/rate-limit";
import { oidcRedirect, safeNext } from "@/lib/auth/redirect";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { RateLimitError } from "@/lib/errors";
import { homePathForUser } from "@/lib/navigation/last-visited";
import { syncThemeCookieForUser } from "@/lib/theme/server";

const FAILURE = "/login?error=oidc_failed";
const LINK_FAILURE = "/account/security?error=oidc_failed";
const FLOW_COOKIES = ["oidc_state", "oidc_nonce", "oidc_link", "oidc_next"] as const;

/**
 * SSO callback: validates state, exchanges the code, verifies the ID token,
 * then either links the provider identity to the signed-in account (`?link=1`
 * flow) or signs the matched/provisioned user in. A first-time verified email
 * provisions a user with no memberships (invite-only access is unchanged);
 * TOTP-enrolled users land on the pending-session 2FA step like email login.
 */
export async function GET(request: Request) {
  const config = oidcConfig();
  if (!config) return oidcRedirect(FAILURE);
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

  if (!code || !state || !expectedState || !nonce || !safeEqualHex(sha256Hex(state), sha256Hex(expectedState)))
    return oidcRedirect(failPath);
  try {
    await checkIpRateLimit("oidc:callback", clientIp(request), 10, 15 * 60_000);
  } catch (error) {
    if (error instanceof RateLimitError) return oidcRedirect(failPath);
    throw error;
  }

  let claims: Awaited<ReturnType<typeof completeOidcLogin>>;
  try {
    claims = await completeOidcLogin(code, nonce);
  } catch (error) {
    if (error instanceof OidcError) return oidcRedirect(failPath);
    throw error;
  }
  if (!claims.email || !claims.emailVerified) return oidcRedirect(failPath);

  if (link) {
    const session = await sessionFor("verified");
    if (!session) return oidcRedirect("/login?next=/account/security");
    const [me] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
    if (!me || me.deactivatedAt || me.email.toLowerCase() !== claims.email) return oidcRedirect(LINK_FAILURE);
    const [bySubject] = await db.select({ id: users.id }).from(users).where(eq(users.oidcSubject, claims.sub)).limit(1);
    if (bySubject && bySubject.id !== me.id) return oidcRedirect(LINK_FAILURE);
    await db.update(users).set({ oidcSubject: claims.sub }).where(eq(users.id, me.id));
    return oidcRedirect("/account/security");
  }

  let [user] = await db.select().from(users).where(eq(users.oidcSubject, claims.sub)).limit(1);
  if (!user) {
    const [byEmail] = await db.select().from(users).where(eq(users.email, claims.email)).limit(1);
    if (byEmail?.oidcSubject && byEmail.oidcSubject !== claims.sub) return oidcRedirect(FAILURE);
    if (byEmail) {
      await db.update(users).set({ oidcSubject: claims.sub }).where(eq(users.id, byEmail.id));
      user = byEmail;
    } else {
      const name = claims.name?.trim().slice(0, 80) || claims.email.split("@")[0] || "User";
      const [created] = await db.insert(users).values({ email: claims.email, name, oidcSubject: claims.sub }).returning();
      if (!created) return oidcRedirect(FAILURE);
      user = created;
    }
  }
  if (!user || user.deactivatedAt) return oidcRedirect(FAILURE);

  const { token } = await createSession(user.id, {
    ip: clientIp(request),
    userAgent: userAgent(request),
    mfaPending: user.totpEnabled,
  });
  await setSessionCookie(token);
  await syncThemeCookieForUser(user.id);
  if (user.totpEnabled) return oidcRedirect("/login/2fa");
  return oidcRedirect(next ?? (await homePathForUser(user.id, user.systemRole)));
}
