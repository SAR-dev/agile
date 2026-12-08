import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import { ActionErrorGuard } from "@/components/system/action-error-guard";
import { AnnouncementBanner } from "@/components/system/announcement-banner";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: "Workspace",
  description: "Issues and wiki",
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
      </body>
    </html>
  );
}
