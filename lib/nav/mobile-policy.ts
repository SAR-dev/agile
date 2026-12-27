/**
 * One central policy for pages that need a desktop viewport.
 *
 * Agile is responsive on phones, not a mobile product: read and quick-capture
 * surfaces work at 390px, while drag-and-drop, rich editing, charts and
 * configuration stay on larger screens. `proxy.ts` is the only enforcement
 * point, so individual pages never carry viewport checks.
 */

const BLOCKED_ROOTS = ["/admin", "/showcase", "/notes", "/print"] as const;
const BLOCKED_SEGMENTS = new Set([
  "board",
  "backlog",
  "roadmap",
  "baselines",
  "epics",
  "triage",
  "releases",
  "sprints",
  "calendar",
  "reports",
  "dashboard",
  "settings",
  "review",
  "labels",
  "edit",
]);

/** True when `pathname` should show the desktop-only notice on a narrow viewport. */
export function isMobileBlocked(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (BLOCKED_ROOTS.some((root) => clean === root || clean.startsWith(`${root}/`))) return true;
  const parts = clean.split("/").filter(Boolean);
  if (parts.includes("new") && parts[0] === "w" && parts.includes("meetings")) return true;
  // Wiki space management pages (`/w/<ws>/wiki/<space>/pages`), but not the global `/w/<ws>/wiki/pages`.
  if (parts[0] === "w" && parts[2] === "wiki" && parts.length === 5 && parts[4] === "pages") return true;
  return parts.some((part) => BLOCKED_SEGMENTS.has(part));
}
