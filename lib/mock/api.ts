import {
  ADMIN_AUDIT,
  ADMIN_HEALTH,
  ANNOUNCEMENTS,
  INVITES,
  MEMBERS,
  PENDING_INVITES,
  SESSIONS,
  STORAGE_FILES,
} from "@/lib/mock/data/admin";
import { ISSUES } from "@/lib/mock/data/issues";
import { NOTIFICATIONS } from "@/lib/mock/data/notifications";
import { CURRENT_USER, PEOPLE } from "@/lib/mock/data/people";
import { PROJECTS } from "@/lib/mock/data/projects";
import { PAGE_VERSIONS, PAGES, SPACES } from "@/lib/mock/data/wiki";
import { WORKSPACES } from "@/lib/mock/data/workspaces";
import type {
  AdminAuditEntry,
  AdminHealth,
  Announcement,
  Invite,
  Issue,
  Member,
  NotificationItem,
  PageVersion,
  PendingInvite,
  Person,
  Project,
  Session,
  Space,
  StorageFile,
  WikiPage,
  Workspace,
} from "@/lib/mock/types";

// Formatting and key parsing live with the real code (`lib/format/date`, `lib/utils`);
// the demo re-exports them so fixtures and screens share one implementation.
export { formatDate, formatDateTime } from "@/lib/format/date";
export type { Issue, Person, Project, Space, WikiPage, Workspace } from "@/lib/mock/types";
export { parseIssueKey } from "@/lib/utils";

import { parseIssueKey } from "@/lib/utils";

function byWorkspace<T extends { workspaceId: string }>(items: T[], workspaceId: string) {
  return items.filter((item) => item.workspaceId === workspaceId);
}

/** The seeded local workspace/project/space use demo slugs; map them onto the mock fixtures. */
const SLUG_ALIASES: Record<string, string> = { demo: "acme" };
const KEY_ALIASES: Record<string, string> = { DEMO: "ENG" };
const SPACE_ALIASES: Record<string, string> = { DOCS: "AUTH" };

function projectKey(key: string): string {
  const upper = key.toUpperCase();
  return KEY_ALIASES[upper] ?? upper;
}

function spaceKey(key: string): string {
  const upper = key.toUpperCase();
  return SPACE_ALIASES[upper] ?? upper;
}

export const mockApi = {
  currentUser: async (): Promise<Person> => CURRENT_USER,

  workspaces: async (): Promise<Workspace[]> => WORKSPACES,

  workspace: async (slug: string): Promise<Workspace | undefined> => {
    const base = WORKSPACES.find((item) => item.slug === (SLUG_ALIASES[slug] ?? slug));
    if (!base || base.slug === slug) return base;
    return { ...base, slug, name: slug === "demo" ? "Demo Workspace" : base.name, initials: slug.slice(0, 2).toUpperCase() };
  },

  people: async (): Promise<Person[]> => PEOPLE,

  projects: async (workspaceId: string): Promise<Project[]> => byWorkspace(PROJECTS, workspaceId),

  project: async (workspaceId: string, key: string): Promise<Project | undefined> => {
    // Aliased keys (DEMO) resolve to the fixture project and keep its canonical key, so the sidebar,
    // breadcrumbs and issue keys (ENG-42) read the same on every route.
    return byWorkspace(PROJECTS, workspaceId).find((item) => item.key === projectKey(key));
  },

  issues: async (workspaceId: string, key?: string): Promise<Issue[]> =>
    byWorkspace(ISSUES, workspaceId).filter((item) => !key || item.projectKey === projectKey(key)),

  issue: async (workspaceId: string, key: string): Promise<Issue | undefined> => {
    const parsed = parseIssueKey(key);
    if (!parsed) return undefined;
    const canonical = projectKey(parsed.projectKey);
    return byWorkspace(ISSUES, workspaceId).find((item) => item.projectKey === canonical && item.number === parsed.number);
  },

  spaces: async (workspaceId: string): Promise<Space[]> => byWorkspace(SPACES, workspaceId),

  space: async (workspaceId: string, key: string): Promise<Space | undefined> =>
    byWorkspace(SPACES, workspaceId).find((item) => item.key === spaceKey(key)),

  pages: async (workspaceId: string, key?: string): Promise<WikiPage[]> =>
    byWorkspace(PAGES, workspaceId).filter((item) => !key || item.spaceKey === spaceKey(key)),

  page: async (workspaceId: string, space: string, pageId: string): Promise<WikiPage | undefined> =>
    byWorkspace(PAGES, workspaceId).find((item) => item.spaceKey === spaceKey(space) && item.id === pageId),

  /** The fixtures model the version history of one page; callers pass its id. */
  pageVersions: async (_pageId: string): Promise<PageVersion[]> => PAGE_VERSIONS,

  notifications: async (workspaceId: string): Promise<NotificationItem[]> => byWorkspace(NOTIFICATIONS, workspaceId),

  members: async (_workspaceId: string): Promise<Member[]> => MEMBERS,

  invites: async (_workspaceId: string): Promise<Invite[]> => INVITES,

  sessions: async (): Promise<Session[]> => SESSIONS,

  storageFiles: async (_workspaceId: string): Promise<StorageFile[]> => STORAGE_FILES,

  pendingInvite: async (token: string): Promise<PendingInvite | undefined> => PENDING_INVITES[token],

  /** `/admin` overview: the counts and the two panels the real page shows. */
  adminOverview: async (): Promise<{
    counts: { users: number; workspaces: number; issues: number };
    audit: AdminAuditEntry[];
    health: AdminHealth;
  }> => ({
    counts: { users: PEOPLE.length, workspaces: WORKSPACES.length, issues: ISSUES.length },
    audit: ADMIN_AUDIT,
    health: ADMIN_HEALTH,
  }),

  adminAudit: async (): Promise<AdminAuditEntry[]> => ADMIN_AUDIT,

  adminHealth: async (): Promise<AdminHealth> => ADMIN_HEALTH,

  adminUsers: async (): Promise<Person[]> => PEOPLE,

  adminWorkspaces: async (): Promise<Workspace[]> => WORKSPACES,

  announcements: async (): Promise<Announcement[]> => ANNOUNCEMENTS,

  storageUsed: async (_workspaceId: string): Promise<number> => STORAGE_FILES.reduce((sum, file) => sum + file.sizeBytes, 0),
};

/** Shape returned by the GET /api/mock/[...path] route. */
export type MockApiResponse<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };
