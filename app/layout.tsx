import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import { ActionErrorGuard } from "@/components/system/action-error-guard";
import { AnnouncementBanner } from "@/components/system/announcement-banner";
import { ServiceWorkerRegister } from "@/components/system/service-worker-register";
import { Toaster } from "@/components/ui/sonner";
import { BASE_NAMESPACES, pickMessages } from "@/i18n/pick-messages";
import "./globals.css";

/** The locale comes from the request (session, cookie, Accept-Language), so the layout is request-specific. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common");
  return {
    title: t("metadata.title"),
    description: t("metadata.description"),
    applicationName: t("appName"),
    appleWebApp: { capable: true, title: t("appName"), statusBarStyle: "default" },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  themeColor: "#0f766e",
  width: "device-width",
  initialScale: 1,
};

// Fonts are self-hosted through @fontsource (no Google Fonts request at build or runtime).
export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className="h-full">
      <body className="min-h-full">
        {/* Base slice only: segment layouts and public pages add their own
            namespaces via nested providers (see i18n/pick-messages.ts). */}
        <NextIntlClientProvider locale={locale} messages={pickMessages(locale, BASE_NAMESPACES)}>
          <AnnouncementBanner />
          {children}
          <Toaster />
          <ActionErrorGuard />
          <ServiceWorkerRegister enabled={process.env.NODE_ENV === "production"} />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
