import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { isMobileBlocked } from "@/lib/nav/mobile-policy";
import { proxy } from "@/proxy";
import { ROUTES } from "../../scripts/screenshots";

describe("mobile route policy", () => {
  it("blocks the desktop-only surfaces", () => {
    for (const route of [
      "/admin",
      "/admin/users",
      "/showcase",
      "/notes",
      "/w/demo/p/DEMO/board",
      "/w/demo/p/DEMO/backlog",
      "/w/demo/p/DEMO/roadmap",
      "/w/demo/p/DEMO/calendar",
      "/w/demo/p/DEMO/sprints",
      "/w/demo/p/DEMO/reports",
      "/w/demo/settings/ai",
      "/w/demo/reports",
      "/w/demo/meetings/calendar",
      "/w/demo/meetings/new",
      "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071/edit",
      "/w/demo/wiki/DOCS/settings",
      "/w/demo/wiki/DOCS/pages",
    ]) {
      expect(isMobileBlocked(route), route).toBe(true);
    }
  });

  it("keeps auth, public and everyday read/capture routes open", () => {
    for (const route of [
      "/",
      "/login",
      "/login/2fa",
      "/docs/docker",
      "/account/profile",
      "/feedback",
      "/w",
      "/w/demo",
      "/w/demo/todos",
      "/w/demo/day-plan",
      "/w/demo/notifications",
      "/w/demo/search",
      "/w/demo/chat",
      "/w/demo/tickets/DEMO-1",
      "/w/demo/p/DEMO/tickets",
      "/w/demo/wiki",
      "/w/demo/wiki/pages",
      "/w/demo/wiki/DOCS",
      "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071",
    ]) {
      expect(isMobileBlocked(route), route).toBe(false);
    }
  });

  it("classifies every captured screenshot route", () => {
    expect(ROUTES.length).toBeGreaterThan(0);
    for (const route of ROUTES) expect(() => isMobileBlocked(route.split("?")[0] ?? route)).not.toThrow();
  });

  it("rewrites blocked routes to the desktop-only notice on mobile", () => {
    const session = "__Host-session=test";
    const blocked = proxy(new NextRequest("http://localhost/w/demo/p/DEMO/board", { headers: { cookie: `mobile=1; ${session}` } }));
    expect(blocked.headers.get("x-middleware-rewrite")).toContain("/desktop-only");
    const hint = proxy(new NextRequest("http://localhost/notes", { headers: { cookie: session, "sec-ch-viewport-width": "390" } }));
    expect(hint.headers.get("x-middleware-rewrite")).toContain("/desktop-only");
    const desktop = proxy(new NextRequest("http://localhost/w/demo/p/DEMO/board", { headers: { cookie: `mobile=0; ${session}` } }));
    expect(desktop.headers.get("x-middleware-rewrite")).toBeNull();
    const allowed = proxy(new NextRequest("http://localhost/w/demo/todos", { headers: { cookie: `mobile=1; ${session}` } }));
    expect(allowed.headers.get("x-middleware-rewrite")).toBeNull();
  });
});
