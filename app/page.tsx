import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { LandingPage } from "@/components/marketing/landing-page";
import { MARKETING_NAMESPACES, pickMessages } from "@/i18n/pick-messages";
import { isDemoMode } from "@/lib/auth/demo";
import { brandDescription, brandTitle } from "@/lib/branding";
import { rememberedPath } from "@/lib/navigation/last-visited";
import { isSystemAdmin } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";

/**
 * Root route. Signed-in people go straight to their workspaces; everyone else sees the public marketing page.
 * The app stays invitation only, so the page links to /login and never offers signup.
 */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("landing");
  return { title: brandTitle(t("metadata.title")), description: brandDescription(t("metadata.description")) };
}

export default async function Home() {
  const ctx = await getCtx();
  if (ctx) {
    if (isSystemAdmin(ctx)) redirect("/admin");
    redirect((await rememberedPath(ctx)) ?? "/w");
  }
  const locale = await getLocale();
  return (
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale, MARKETING_NAMESPACES)}>
      <LandingPage demo={isDemoMode()} />
    </NextIntlClientProvider>
  );
}
