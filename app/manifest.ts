import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { brandDescription, DEFAULT_PRIMARY_COLOR, getBranding } from "@/lib/branding";

/**
 * Web app manifest. Served at /manifest.webmanifest and linked automatically by Next.js.
 * Colors mirror the Warm Paper tokens (`--background`, `--primary`) in app/globals.css.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  // Read at request time: the prebuilt image must pick up the operator's values.
  await connection();
  const { appName, primaryColor } = getBranding();
  return {
    id: "/",
    name: appName ?? "Agile Workspace",
    short_name: appName ?? "Agile",
    description: brandDescription("Issues and wiki"),
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#fbfaf7",
    theme_color: primaryColor ?? DEFAULT_PRIMARY_COLOR,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
