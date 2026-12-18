/** Project icon rules shared by server and browser (docs/decisions.md, Project icons). */

export const PROJECT_ICON_PRESETS = [
  "rocket",
  "star",
  "zap",
  "flame",
  "bug",
  "code",
  "terminal",
  "database",
  "server",
  "cloud",
  "globe",
  "smartphone",
  "shield",
  "lock",
  "wrench",
  "package",
  "book-open",
  "megaphone",
  "chart-column",
  "palette",
  "flask-conical",
  "heart",
  "leaf",
  "compass",
] as const;

export type ProjectIconPreset = (typeof PROJECT_ICON_PRESETS)[number];

/** Default cap when no admin limit is stored; independent of the workspace attachment quota. No SVG: it can carry script. */
export const MAX_PROJECT_ICON_BYTES = 256 * 1024;

/** Absolute sanity ceiling for the request schema; the effective limit is the admin-configured project_icon context limit. */
export const MAX_PROJECT_ICON_UPLOAD_BYTES = 5 * 1024 * 1024;

export const PROJECT_ICON_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;

export type ProjectIconMime = keyof typeof PROJECT_ICON_TYPES;

/** Window event: something changed a project icon, so the shell should reload its copy. */
export const PROJECT_ICONS_CHANGED = "project-icons-changed";

/** Window event: project settings that the shell's sidebar shows (triage) were saved. */
export const PROJECT_NAV_CHANGED = "project-nav-changed";

/** What any view needs to draw one project's icon. */
export type ProjectIconData = { projectId: string; projectKey: string; iconKey: string | null };

export function presetOf(iconKey: string | null): ProjectIconPreset | null {
  const name = iconKey?.startsWith("preset:") ? iconKey.slice("preset:".length) : null;
  return PROJECT_ICON_PRESETS.find((preset) => preset === name) ?? null;
}

/** URL of an uploaded icon; the version parameter changes with every upload. */
export function uploadedIconSrc(projectId: string, iconKey: string | null): string | null {
  if (!iconKey?.startsWith("icons/")) return null;
  const file = iconKey.slice(iconKey.lastIndexOf("/") + 1);
  return `/api/projects/${projectId}/icon?v=${encodeURIComponent(file)}`;
}
