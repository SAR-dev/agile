import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { db } from "@/db/index";
import { userSettings } from "@/db/schema/identity";
import { getSession } from "@/lib/auth/session";
import { localeCookie } from "./config";
import { resolveLocale } from "./resolve";

/**
 * Request-scoped next-intl configuration. The locale is resolved on the server
 * only: a client cannot choose it (see docs/ai-integration.md, section 9).
 */
export default getRequestConfig(async () => {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const session = await getSession();
  const userLocale = session
    ? ((await db.select({ locale: userSettings.locale }).from(userSettings).where(eq(userSettings.userId, session.userId)).limit(1))[0]
        ?.locale ?? null)
    : null;
  const locale = resolveLocale({
    userLocale,
    cookie: cookieStore.get(localeCookie)?.value,
    acceptLanguage: headerStore.get("accept-language"),
  });
  return { locale, messages: (await import(`../messages/${locale}.json`)).default };
});
