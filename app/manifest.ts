import type { MetadataRoute } from "next";

/**
 * Web app manifest. Served at /manifest.webmanifest and linked automatically by Next.js.
 * Colors mirror the Warm Paper tokens (`--background`, `--primary`) in app/globals.css.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Agile Workspace",
    short_name: "Agile",
    description: "Issues and wiki",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#fbfaf7",
    theme_color: "#0f766e",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
