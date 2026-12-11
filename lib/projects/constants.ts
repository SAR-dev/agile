/**
 * Stored label colours (data, not styling). New writes store design-token
 * names; rows written before A13 store hex, which `resolveLabelColor` maps
 * back to the nearest token at render time. Kept outside components so UI
 * code uses tokens only.
 */
export const LABEL_COLORS = ["neutral", "teal", "blue", "green", "amber", "red", "purple"] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];

export const DEFAULT_LABEL_COLOR: LabelColor = "neutral";

/** Legacy hex values (Warm Paper token hexes + the old default) and their tokens. */
const LEGACY_HEX_TO_TOKEN: Record<string, LabelColor> = {
  "#6b6157": "neutral",
  "#0f766e": "teal",
  "#0b5f58": "teal",
  "#1b4fc4": "blue",
  "#2563eb": "blue",
  "#7fb2f0": "blue",
  "#b7791f": "amber",
  "#8a5f14": "amber",
  "#c9372c": "red",
  "#9b2a20": "red",
  "#7c3aed": "purple",
};

/** Resolve any stored colour (token name or legacy hex) to a palette token. */
export function resolveLabelColor(stored: string | null | undefined): LabelColor {
  if (!stored) return DEFAULT_LABEL_COLOR;
  if ((LABEL_COLORS as readonly string[]).includes(stored)) return stored as LabelColor;
  return LEGACY_HEX_TO_TOKEN[stored.toLowerCase()] ?? DEFAULT_LABEL_COLOR;
}
