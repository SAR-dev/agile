import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SEED_IDS } from "@/db/seed-ids";
import { ROUTES } from "../scripts/screenshots";

/**
 * Keeps the screenshot job honest: every page route must be captured, or be
 * listed below with the reason it cannot be.
 */

/** Seeded values for dynamic segments (see db/seed.ts). */
const SEGMENTS: Record<string, string> = {
  ws: "demo",
  slug: "docker",
  key: "DEMO",
  "KEY-N": "DEMO-1",
  space: "DOCS",
  pageId: SEED_IDS.page,
  templateId: SEED_IDS.template,
  id: SEED_IDS.sprint,
  meetingId: SEED_IDS.meeting,
  userId: SEED_IDS.member,
};

/** Pages the screenshot job cannot visit and why. Keep this list short. */
const EXCLUDED = new Map<string, string>([
  ["/feedback/00000000-0000-4000-8000-000000000050", "the seed has no feedback post"],
  ["/admin", "needs a system-admin session"],
  ["/admin/users", "needs a system-admin session"],
  ["/admin/workspaces", "needs a system-admin session"],
  ["/admin/activity", "needs a system-admin session"],
  ["/admin/health", "needs a system-admin session"],
  ["/admin/announcements", "needs a system-admin session"],
  ["/admin/audit", "needs a system-admin session"],
  ["/admin/settings/images", "needs a system-admin session"],
  ["/admin/settings/video", "needs a system-admin session"],
  ["/admin/settings/virus-scan", "needs a system-admin session"],
  ["/admin/settings/reactions", "needs a system-admin session"],
  ["/print/demo/DOCS/00000000-0000-4000-8000-000000000071", "opens the print dialog; the same page is captured at its view route"],
]);

function pageFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name === "page.tsx")
    .map((entry) => path.join(entry.parentPath, entry.name));
}

/** `app/w/[ws]/tickets/[KEY-N]/page.tsx` → `/w/demo/tickets/DEMO-1` */
function toRoute(file: string): string {
  const parts = path
    .relative(path.resolve("app"), path.dirname(file))
    .split(path.sep)
    .filter((part) => part && !/^\(.*\)$/.test(part));
  const resolved = parts.map((part) => {
    if (!part.startsWith("[") || !part.endsWith("]")) return part;
    const name = part.slice(1, -1);
    if (name === "token") return parts[0] === "auth" ? "magic-demo-token" : "screenshot-invite-token";
    const value = SEGMENTS[name];
    if (!value) throw new Error(`No seeded value for dynamic segment [${name}] in ${file}`);
    return value;
  });
  return `/${resolved.join("/")}`;
}

describe("screenshot coverage", () => {
  const routes = pageFiles(path.resolve("app")).map(toRoute).sort();
  const captured = ROUTES.map((route) => route.split("?")[0] ?? route);

  it("captures every page route (or documents why not)", () => {
    const missing = routes.filter((route) => !captured.includes(route) && !EXCLUDED.has(route));
    expect(missing).toEqual([]);
  });

  it("has no stale exclusions", () => {
    for (const route of EXCLUDED.keys()) expect(routes, route).toContain(route);
  });

  it("has no screenshot entry that is not a real page", () => {
    for (const route of captured) expect(routes, route).toContain(route);
  });
});
