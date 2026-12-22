import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-sans-jp/400.css";
import "@fontsource/ibm-plex-sans-jp/500.css";
import "@fontsource/ibm-plex-sans-jp/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import mono500Url from "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2";
import sans400Url from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2";
import sans600Url from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2";
import { ActionErrorGuard } from "@/components/system/action-error-guard";
import { AnnouncementBanner } from "@/components/system/announcement-banner";
import { BrandingProvider } from "@/components/system/branding";
import { ServiceWorkerRegister } from "@/components/system/service-worker-register";
import { Toaster } from "@/components/ui/sonner";
import { BASE_NAMESPACES, pickMessages } from "@/i18n/pick-messages";
import { brandColorCss, brandDescription, brandTitle, DEFAULT_PRIMARY_COLOR, getBranding } from "@/lib/branding";
import { env } from "@/lib/env";
import "./globals.css";

/** The locale comes from the request (session, cookie, Accept-Language), so the layout is request-specific. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common");
  const title = brandTitle(t("metadata.title"));
  const description = brandDescription(t("metadata.description"));
  return {
    // Absolute URLs — the social image above all — resolve against the public origin.
    metadataBase: env.APP_URL,
    title,
    description,
    applicationName: t("appName"),
    appleWebApp: { capable: true, title: t("appName"), statusBarStyle: "default" },
    formatDetection: { telephone: false },
    openGraph: { type: "website", url: "/", siteName: t("appName"), title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export async function generateViewport(): Promise<Viewport> {
  // Branding is runtime configuration: never bake the build machine's value in.
  await connection();
  return {
    themeColor: getBranding().primaryColor ?? DEFAULT_PRIMARY_COLOR,
    width: "device-width",
    initialScale: 1,
  };
}

// Fonts are self-hosted through @fontsource (no Google Fonts request at build or runtime).
export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const { logoUrl, primaryColor } = getBranding();
  return (
    <html lang={locale} className="h-full">
      <head>
        {/* Preload the latin text faces so hero/headings paint in IBM Plex immediately (no FOUT). */}
        <link rel="preload" href={sans400Url} as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href={sans600Url} as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href={mono500Url} as="font" type="font/woff2" crossOrigin="anonymous" />
        {/* Safe to inline: lib/env.ts only accepts #rrggbb. */}
        {primaryColor ? <style>{brandColorCss(primaryColor)}</style> : null}
      </head>
      <body className="min-h-full">
        {/* Base slice only: segment layouts and public pages add their own
            namespaces via nested providers (see i18n/pick-messages.ts). */}
        <NextIntlClientProvider locale={locale} messages={pickMessages(locale, BASE_NAMESPACES)}>
          <BrandingProvider logoUrl={logoUrl}>
            <AnnouncementBanner />
            {children}
            <Toaster />
            <ActionErrorGuard />
            <ServiceWorkerRegister enabled={process.env.NODE_ENV === "production"} />
          </BrandingProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
