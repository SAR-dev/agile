/**
 * URL → shell section. The shared layout owns the rail, sidebar and top bar, so the
 * active state has to come from the route itself (a page cannot tell the shell what
 * to highlight before it mounts). Titles still come from the page via `ShellBreadcrumb`.
 */

export type FrameSection =
  | "home"
  | "dashboard"
  | "reports"
  | "projects"
  | "search"
  | "notifications"
  | "people"
  | "overview"
  | "board"
  | "backlog"
  | "tickets"
  | "triage"
  | "epics"
  | "sprints"
  | "sprint-report"
  | "roadmap"
  | "releases"
  | "docs"
  | "calendar"
  | "chat"
  | "meetings"
  | "todos"
  | "day-plan"
  | "team"
  | "baselines"
  | "project-reports"
  | "project-settings"
  | "ticket"
  | "wiki"
  | "wiki-space"
  | "settings"
  | "account"
  | "notes"
  | "feedback"
  | "admin";

function segments(pathname: string): string[] {
  return pathname.split("/").filter(Boolean);
}

/** `/w/acme/p/ENG/board` → the section that owns the rail and sidebar. */
export function sectionFromPath(pathname: string): FrameSection {
  const parts = segments(pathname);
  if (parts[0] === "account") return "account";
  if (parts[0] === "notes") return "notes";
  if (parts[0] === "admin") return "admin";
  if (parts[0] === "feedback") return "feedback";
  if (parts[0] !== "w" || !parts[1]) return "home";

  const [area, second, third] = parts.slice(2);
  if (!area) return "home";
  if (area === "dashboard") return "dashboard";
  if (area === "reports") return "reports";
  if (area === "projects") return "projects";
  if (area === "meetings") return "meetings";
  if (area === "chat") return "chat";
  if (area === "todos") return "todos";
  if (area === "day-plan") return "day-plan";
  if (area === "team-now") return "team";
  if (area === "search") return "search";
  if (area === "notifications") return "notifications";
  if (area === "people") return "people";
  if (area === "tickets") return "ticket";
  if (area === "settings") return "settings";
  if (area === "wiki") return parts.length === 3 ? "wiki" : "wiki-space";
  if (area === "p" && second) {
    if (!third) return "overview";
    if (third === "board") return "board";
    if (third === "backlog") return "backlog";
    if (third === "tickets") return "tickets";
    if (third === "triage") return "triage";
    if (third === "epics") return "epics";
    if (third === "sprints") return parts[5] ? "sprint-report" : "sprints";
    if (third === "roadmap") return "roadmap";
    if (third === "releases") return "releases";
    if (third === "docs") return "docs";
    if (third === "calendar") return "calendar";
    if (third === "baselines") return "baselines";
    if (third === "reports") return "project-reports";
    if (third === "settings") return "project-settings";
    return "board";
  }
  return "home";
}

/**
 * `/w/acme/p/ENG/board` → `ENG` (the sidebar's project scope). An ticket page,
 * `/w/acme/tickets/ENG-42`, has no `/p/` segment, so its project key is the ticket key's prefix.
 */
export function projectKeyFromPath(pathname: string): string | undefined {
  const parts = segments(pathname);
  if (parts[0] !== "w") return undefined;
  if (parts[2] === "p") return parts[3];
  if (parts[2] === "tickets") return /^([A-Z][A-Z0-9]{1,9})-\d+$/.exec(parts[3] ?? "")?.[1];
  return undefined;
}

/** `/w/acme/wiki/ENG/...` → `ENG` (the sidebar's wiki space). */
export function spaceKeyFromPath(pathname: string): string | undefined {
  const parts = segments(pathname);
  return parts[0] === "w" && parts[2] === "wiki" ? parts[3] : undefined;
}

/** `/account/security` → `security` (which account nav item is active). */
export function accountPageFromPath(pathname: string): "profile" | "security" | "workspaces" | "notifications" | undefined {
  const parts = segments(pathname);
  if (parts[0] !== "account") return undefined;
  const page = parts[1];
  return page === "profile" || page === "security" || page === "workspaces" || page === "notifications" ? page : undefined;
}

/** `/w/acme/settings/invites` → `invites` (which workspace-settings nav item is active). */
export function settingsNavFromPath(pathname: string): string {
  const parts = segments(pathname);
  if (parts[0] !== "w" || parts[2] !== "settings") return "general";
  const first = parts[3];
  if (
    first === "members" ||
    first === "invites" ||
    first === "statuses" ||
    first === "types" ||
    first === "tokens" ||
    first === "webhooks" ||
    first === "automations" ||
    first === "storage" ||
    first === "ai"
  )
    return first;
  return "general";
}

export type AdminPage =
  | "overview"
  | "users"
  | "workspaces"
  | "activity"
  | "health"
  | "audit"
  | "announcements"
  | "settings"
  | "video-settings"
  | "virus-scan"
  | "reactions";

/** `/admin/users` → `users` (which admin nav item is active). */
export function adminPageFromPath(pathname: string): AdminPage {
  const parts = segments(pathname);
  if (parts[0] !== "admin") return "overview";
  const page = parts[1];
  // Four pages live under /admin/settings, so the sub-path picks the active item.
  if (page === "settings") {
    if (parts[2] === "video") return "video-settings";
    if (parts[2] === "virus-scan") return "virus-scan";
    if (parts[2] === "reactions") return "reactions";
    return "settings";
  }
  return page === "users" ||
    page === "workspaces" ||
    page === "activity" ||
    page === "health" ||
    page === "audit" ||
    page === "announcements"
    ? page
    : "overview";
}

export type NotificationFilter = "all" | "unread" | "mentions" | "snoozed" | "archived";

/** `?filter=mentions` → which Notifications sidebar item is active; anything else is All. */
export function notificationFilterFromParam(value: string | null | undefined): NotificationFilter {
  return value === "unread" || value === "mentions" || value === "snoozed" || value === "archived" ? value : "all";
}
