import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import type * as React from "react";
import { AUTH_NAMESPACES, pickMessages } from "@/i18n/pick-messages";

/** Login segment: slice the client message payload to the auth namespaces. */
export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale, AUTH_NAMESPACES)}>
      {children}
    </NextIntlClientProvider>
  );
}
