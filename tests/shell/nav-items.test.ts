import { describe, expect, it } from "vitest";
import { isProjectSection, PROJECT_GROUP_LABEL_KEYS, railItems, type SidebarInput, sidebarFor } from "@/components/shell/nav-items";
import { type AdminPage, type FrameSection, notificationFilterFromParam } from "@/components/shell/shell-nav";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const SECTIONS: FrameSection[] = [
  "home",
  "dashboard",
  "reports",
  "projects",
  "search",
  "notifications",
  "people",
  "overview",
  "board",
  "backlog",
  "tickets",
  "triage",
  "epics",
  "sprints",
  "sprint-report",
  "roadmap",
  "releases",
  "docs",
  "calendar",
  "chat",
  "meetings",
  "todos",
  "baselines",
  "project-reports",
  "project-settings",
  "ticket",
  "wiki",
  "wiki-space",
  "settings",
  "account",
  "admin",
];

/** Areas with no sidebar of their own: the page gets the full width (sections 4 and 7 of sidenav-rework.md). */
const NO_SIDEBAR: FrameSection[] = ["dashboard", "projects", "search", "meetings", "todos", "people", "chat"];
const WITH_SIDEBAR = SECTIONS.filter((section) => !NO_SIDEBAR.includes(section));

/** Throws on a missing key, so a typo or a catalog gap fails the test instead of rendering the key. */
const tFor = (messages: { nav: Record<string, string> }) => (key: string) => {
  const value = messages.nav[key];
  if (value === undefined) throw new Error(`missing nav.${key}`);
  return value;
};
const t = tFor(en);

const workspace = { slug: "acme", name: "Acme", initials: "AC", aiChat: true };

function sidebarOrNull(section: FrameSection, extra: Partial<SidebarInput> = {}) {
  return sidebarFor({
    t,
    workspace,
    section,
    projectKey: "ENG",
    canManageProject: true,
    triage: { enabled: true, count: 0 },
    spaceKey: "DOCS",
    accountPage: "profile",
    settingsItem: "general",
    adminPage: "overview" as AdminPage,
    ...extra,
  });
}

function sidebar(section: FrameSection, extra: Partial<SidebarInput> = {}) {
  const result = sidebarOrNull(section, extra);
  if (!result) throw new Error(`${section} has no sidebar`);
  return result;
}

describe("railItems", () => {
  it("marks exactly one item active in every section that owns a rail entry", () => {
    // Notifications and Search live in the top bar; the account and people profiles have no rail entry.
    const noRail = new Set<FrameSection>(["account", "notifications", "people", "search"]);
    for (const section of SECTIONS.filter((s) => !noRail.has(s))) {
      const active = railItems(t, workspace, section, false).filter((item) => item.active);
      expect(active, section).toHaveLength(1);
    }
  });

  it("offers AI chat only where it can be used", () => {
    const ids = (aiChat: boolean) => railItems(t, { ...workspace, aiChat }, "chat", false).map((item) => item.id);
    expect(ids(true)).toContain("ai-chat");
    expect(ids(false)).not.toContain("ai-chat");
  });

  it("marks nothing active on a person's profile", () => {
    expect(railItems(t, workspace, "people", false).filter((item) => item.active)).toEqual([]);
    expect(sidebarOrNull("people")).toBeNull();
  });

  it("puts dashboard under Home and settings under Settings", () => {
    const activeId = (section: FrameSection) => railItems(t, workspace, section, false).find((item) => item.active)?.id;
    expect(activeId("dashboard")).toBe("home");
    expect(activeId("settings")).toBe("settings");
    expect(activeId("board")).toBe("projects");
    expect(activeId("ticket")).toBe("projects");
  });

  it("calls the projects destination Projects, not Tickets", () => {
    const item = railItems(t, workspace, "home", false).find((entry) => entry.href === "/w/acme/projects");
    expect(item?.label).toBe("Projects");
  });

  it("never builds /w// links when there is no workspace", () => {
    const empty = { slug: "", name: "Account", initials: "AC" };
    for (const section of SECTIONS) {
      for (const signedIn of [true, false]) {
        for (const item of railItems(t, empty, section, false, signedIn)) {
          expect(item.href, `${section}/${item.id}`).not.toContain("/w//");
        }
      }
    }
    expect(railItems(t, empty, "account", false, false)).toEqual([]);
    expect(railItems(t, empty, "account", false, true).map((item) => item.id)).toEqual(["workspaces"]);
  });

  it("pins Notes, Docs and Settings to the bottom group and leaves switching to the workspace menu", () => {
    for (const section of SECTIONS.filter((s) => s !== "admin")) {
      const items = railItems(t, workspace, section, false);
      const bottom = items.filter((item) => item.bottom);
      expect(
        bottom.map((item) => item.id),
        section,
      ).toEqual(["notes", "docs", "settings"]);
      expect(items.slice(-3), section).toEqual(bottom);
      expect(
        items.map((item) => item.id),
        section,
      ).not.toContain("workspaces");
    }
    expect(railItems(t, workspace, "todos", false).find((item) => item.active)?.id).toBe("todos");
  });

  it("orders personal entries, then the Workspace group, then Projects", () => {
    const items = railItems(t, workspace, "home", false);
    expect(items.map((item) => item.id)).toEqual([
      "home",
      "day-plan",
      "todos",
      "ai-chat",
      "meetings",
      "team",
      "reports",
      "wiki",
      "projects",
      "notes",
      "docs",
      "settings",
    ]);
    expect(items.filter((item) => item.heading).map((item) => item.id)).toEqual(["meetings"]);
    expect(railItems(t, workspace, "reports", false).find((item) => item.active)?.id).toBe("reports");
    expect(railItems(t, workspace, "meetings", false).find((item) => item.active)?.id).toBe("meetings");
    expect(items.find((item) => item.id === "meetings")?.href).toBe("/w/acme/meetings/calendar");
  });

  it("leaves the unread dot to the top bar", () => {
    const dots = railItems(t, workspace, "home", true).filter((item) => item.dot);
    expect(dots).toEqual([]);
  });

  it("uses the workspace-list icon, not Home, for the admin rail's workspace link", () => {
    const [list] = railItems(t, workspace, "admin", false);
    const home = railItems(t, workspace, "home", false).find((item) => item.id === "home");
    expect(list?.icon).not.toBe(home?.icon);
  });
});

describe("notificationFilterFromParam", () => {
  it("accepts the known filters and falls back to all", () => {
    expect(notificationFilterFromParam("unread")).toBe("unread");
    expect(notificationFilterFromParam("archived")).toBe("archived");
    expect(notificationFilterFromParam("nope")).toBe("all");
    expect(notificationFilterFromParam(null)).toBe("all");
  });
});

describe("sidebarFor", () => {
  it("gives every item an icon (no first-letter fallback) and a unique id", () => {
    for (const section of WITH_SIDEBAR) {
      const { items } = sidebar(section);
      expect(items.length, section).toBeGreaterThan(0);
      for (const item of items) expect(item.icon, `${section}/${item.id}`).toBeDefined();
      expect(new Set(items.map((item) => item.id)).size, section).toBe(items.length);
    }
  });

  it("never reuses one icon for two entries of the same sidebar", () => {
    for (const section of WITH_SIDEBAR) {
      const icons = sidebar(section).items.map((item) => item.icon);
      expect(new Set(icons).size, section).toBe(icons.length);
    }
    for (const settingsItem of ["general", "members", "tokens", "automations"]) {
      const icons = sidebar("settings", { settingsItem }).items.map((item) => item.icon);
      expect(new Set(icons).size).toBe(icons.length);
    }
  });

  it("resolves every label in both catalogs", () => {
    for (const messages of [en, ja]) {
      const tl = tFor(messages);
      for (const section of SECTIONS) {
        expect(() => railItems(tl, workspace, section, false), section).not.toThrow();
        expect(() => sidebarFor({ t: tl, workspace, section, settingsItem: "general", adminPage: "overview" }), section).not.toThrow();
      }
    }
  });

  it("has no back-to-workspace entry in the settings sidebar", () => {
    expect(sidebar("settings").items.some((item) => item.id === "workspace")).toBe(false);
  });

  it("lists the full project and settings navigation", () => {
    expect(sidebar("board").items.map((item) => item.id)).toEqual([
      "overview",
      "board",
      "backlog",
      "tickets",
      "triage",
      "epics",
      "sprints",
      "roadmap",
      "releases",
      "calendar",
      "reports",
      "baselines",
      "project-settings",
    ]);
    expect(sidebar("settings").items.map((item) => item.id)).toEqual([
      "general",
      "members",
      "invites",
      "statuses",
      "types",
      "tokens",
      "webhooks",
      "automations",
      "storage",
      "ai",
    ]);
  });

  it("offers project settings only to people who can manage the project", () => {
    for (const canManageProject of [false, undefined]) {
      const ids = sidebar("board", { canManageProject }).items.map((item) => item.id);
      expect(ids).not.toContain("project-settings");
    }
  });

  it("groups project navigation as Overview, Work, Plan, Team, Insights, then Settings", () => {
    const items = sidebar("board").items;
    expect(items.map((item) => item.group ?? "none")).toEqual([
      "none", // overview: above the groups, no header
      "work", // board
      "work", // backlog
      "work", // tickets
      "work", // triage
      "plan", // epics
      "plan", // sprints
      "plan", // roadmap
      "plan", // releases
      "plan", // calendar
      "insights", // reports
      "insights", // baselines
      "none", // project settings
    ]);
    // Settings sits with the other entries: no divider, no pinned footer.
    expect(items.filter((item) => item.separated)).toEqual([]);
    expect(items.at(-1)?.id).toBe("project-settings");
    expect(items.at(-1)?.label).toBe("Settings");
  });

  it("has a header label in both catalogs for every project group", () => {
    for (const messages of [en, ja]) {
      for (const key of Object.values(PROJECT_GROUP_LABEL_KEYS)) expect(messages.nav[key as keyof typeof messages.nav], key).toBeTruthy();
    }
  });

  it("shows one Docs entry under Team only when a linked space is open to the caller", () => {
    const ids = (docs?: { key: string; name: string }[]) => sidebar("board", { docs }).items.map((item) => item.id);
    expect(ids()).not.toContain("docs");
    expect(ids([])).not.toContain("docs");
    const one = sidebar("board", { docs: [{ key: "DOCS", name: "Handbook" }] }).items;
    const several = sidebar("board", {
      docs: [
        { key: "DOCS", name: "Handbook" },
        { key: "OPS", name: "Runbooks" },
      ],
    }).items;
    for (const items of [one, several]) {
      expect(items.filter((item) => item.id === "docs")).toHaveLength(1);
      const docs = items.find((item) => item.id === "docs");
      expect(docs).toMatchObject({ href: "/w/acme/p/ENG/docs", group: "team", active: false });
      // Never one entry per space.
      expect(items.some((item) => item.id.startsWith("space:"))).toBe(false);
    }
    expect(sidebar("docs", { docs: [{ key: "DOCS", name: "Handbook" }] }).items.find((item) => item.id === "docs")?.active).toBe(true);
    // An old link to the page with nothing linked still shows where you are.
    expect(sidebar("docs").items.find((item) => item.id === "docs")?.active).toBe(true);
    expect(isProjectSection("docs")).toBe(true);
  });

  it("has no Chat entry: the top bar's Ask AI button is the way in", () => {
    expect(sidebar("board").items.map((item) => item.id)).not.toContain("chat");
    expect(isProjectSection("chat")).toBe(false);
  });

  it("hides Triage when the project disables it and badges it with the open count", () => {
    const off = sidebar("board", { triage: { enabled: false, count: 0 } }).items;
    expect(off.map((item) => item.id)).not.toContain("triage");
    const on = sidebar("board", { triage: { enabled: true, count: 3 } }).items;
    expect(on.find((item) => item.id === "triage")?.badge).toBe(3);
    const empty = sidebar("board", { triage: { enabled: true, count: 0 } }).items;
    expect(empty.find((item) => item.id === "triage")?.badge).toBeUndefined();
  });

  it("links Reports to the project page and marks it active there", () => {
    const reports = sidebar("board").items.find((item) => item.id === "reports");
    expect(reports).toMatchObject({ href: "/w/acme/p/ENG/reports", active: false });
    const open = sidebar("project-reports").items;
    expect(open.filter((item) => item.active).map((item) => item.id)).toEqual(["reports"]);
    expect(
      railItems(t, workspace, "project-reports", false)
        .filter((item) => item.active)
        .map((item) => item.id),
    ).toEqual(["projects"]);
  });

  it("lists Home views and grouped Reports with one active item each", () => {
    const home = sidebar("home");
    expect(home.items.map((item) => item.id)).toEqual([
      "assigned",
      "watching",
      "mentions",
      "sprints",
      "recent",
      "starred",
      "activity",
      "saved",
    ]);
    expect(home.items.filter((item) => item.active).map((item) => item.id)).toEqual(["assigned"]);

    const reports = sidebar("reports");
    expect(reports.items.filter((item) => item.active).map((item) => item.id)).toEqual(["report:aging"]);
    expect([...new Set(reports.items.map((item) => item.group))]).toEqual(["flow", "team", "plan"]);
  });

  it("has no sidebar for Dashboard, Projects and Search (no shared fallback list)", () => {
    for (const section of NO_SIDEBAR) expect(sidebarOrNull(section), section).toBeNull();
    for (const section of WITH_SIDEBAR) expect(sidebarOrNull(section), section).not.toBeNull();
  });

  it("lists the Notifications filters, linkable and with one active item", () => {
    const items = sidebar("notifications").items;
    expect(items.map((item) => item.id)).toEqual(["all", "unread", "mentions", "snoozed", "archived"]);
    expect(items.map((item) => item.href)).toEqual([
      "/w/acme/notifications",
      "/w/acme/notifications?filter=unread",
      "/w/acme/notifications?filter=mentions",
      "/w/acme/notifications?filter=snoozed",
      "/w/acme/notifications?filter=archived",
    ]);
    expect(items.filter((item) => item.active).map((item) => item.id)).toEqual(["all"]);
    expect(
      sidebar("notifications", { notificationFilter: "mentions" })
        .items.filter((item) => item.active)
        .map((item) => item.id),
    ).toEqual(["mentions"]);
  });

  it("badges the Notifications filters with counts and hides zero counts", () => {
    const items = sidebar("notifications", { notificationCounts: { unread: 4, mentions: 0, snoozed: 2 } }).items;
    const badge = (id: string) => items.find((item) => item.id === id)?.badge;
    expect(badge("unread")).toBe(4);
    expect(badge("mentions")).toBe(0);
    expect(badge("snoozed")).toBe(2);
    expect(badge("all")).toBeUndefined();
    expect(badge("archived")).toBeUndefined();
  });

  it("does not add a wiki search link that points at the global search page", () => {
    expect(sidebar("wiki-space").items.map((item) => item.id)).toEqual(["all", "space"]);
  });

  it("highlights Tickets on an ticket page", () => {
    expect(sidebar("ticket").items.find((item) => item.active)?.id).toBe("tickets");
  });

  it("has an active item for each project, settings and admin page", () => {
    // Chat has no sidebar entry, so its page highlights nothing.
    for (const section of SECTIONS.filter(isProjectSection)) {
      const active = sidebar(section).items.filter((item) => item.active);
      expect(active, section).toHaveLength(1);
    }
    expect(sidebar("settings", { settingsItem: "tokens" }).items.find((item) => item.active)?.id).toBe("tokens");
    expect(sidebar("admin", { adminPage: "audit" }).items.find((item) => item.active)?.id).toBe("audit");
  });
});
