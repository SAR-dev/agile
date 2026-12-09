import type { Metadata, Viewport } from "next";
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
import "./globals.css";

export const metadata: Metadata = {
  title: "Workspace",
  description: "Issues and wiki",
  applicationName: "Agile",
  appleWebApp: { capable: true, title: "Agile", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0f766e",
  width: "device-width",
  initialScale: 1,
};

// Fonts are self-hosted through @fontsource (no Google Fonts request at build or runtime).
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full">
        <AnnouncementBanner />
        {children}
        <Toaster />
        <ActionErrorGuard />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
