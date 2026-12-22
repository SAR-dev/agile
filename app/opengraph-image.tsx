import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { brandDescription, DEFAULT_PRIMARY_COLOR, getBranding } from "@/lib/branding";
import { env } from "@/lib/env";

/**
 * The social-preview card (Open Graph, also used by Twitter/X via og:image).
 * Rendered per request: branding is runtime configuration, so the build
 * machine's environment never lands in the image.
 */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Warm Paper colours from globals.css — satori cannot read CSS variables. */
const CARD = { background: "#fbfaf7", color: "#2b2622", muted: "#6f655b" } as const;

export default async function Image() {
  await connection();
  const t = await getTranslations("common");
  const { appName, primaryColor } = getBranding();
  const name = appName ?? t("appName");
  const line = brandDescription(t("metadata.description"));
  const accent = primaryColor ?? DEFAULT_PRIMARY_COLOR;
  const host = new URL(env.APP_URL).host;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: CARD.background,
        color: CARD.color,
        padding: "80px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "36px" }}>
        <div style={{ width: "104px", height: "104px", borderRadius: "26px", background: accent }} />
        <div style={{ fontSize: "80px", fontWeight: 600 }}>{name}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "28px" }}>
        <div style={{ fontSize: "44px", color: CARD.muted }}>{line}</div>
        <div style={{ display: "flex", alignItems: "center", gap: "18px", fontSize: "32px", color: CARD.muted }}>
          <div style={{ width: "20px", height: "20px", borderRadius: "10px", background: accent }} />
          {host}
        </div>
      </div>
    </div>,
    { ...size },
  );
}
