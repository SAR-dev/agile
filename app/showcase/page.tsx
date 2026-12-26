import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { pickMessages, SHOWCASE_NAMESPACES } from "@/i18n/pick-messages";
import { getSession } from "@/lib/auth/session";
import { Showcase } from "./showcase-client";

export const instant = false;

/** Component catalogue with demo data: keep it out of search indexes. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** The language switcher is for signed-out visitors: a signed-in user's stored language wins over the cookie. */
export default async function ShowcasePage() {
  const session = await getSession();
  const locale = await getLocale();
  // Key by locale so a client-side language switch re-initializes the nested provider's messages.
  return (
    <NextIntlClientProvider key={locale} locale={locale} messages={pickMessages(locale, SHOWCASE_NAMESPACES)}>
      <Showcase signedIn={Boolean(session)} />
    </NextIntlClientProvider>
  );
}
