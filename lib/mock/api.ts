import {
  AI_SETTINGS,
  AI_USAGE,
  CURRENT_USER,
  INVITES,
  ISSUES,
  MEMBERS,
  NOTIFICATIONS,
  PAGE_VERSIONS,
  PAGES,
  PENDING_INVITES,
  PEOPLE,
  PROJECTS,
  SESSIONS,
  SPACES,
  STORAGE_FILES,
  WORKSPACES,
} from "@/lib/mock/data";
import type {
  AiSettings,
  AiUsageDay,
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

export type { Issue, Person, Project, Space, WikiPage, Workspace } from "@/lib/mock/types";

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDate(value: string | null | undefined) {
  const date = parseDate(value);
  return date ? shortDate.format(date) : "—";
}

export function formatDateTime(value: string | null | undefined) {
  const date = parseDate(value);
  return date ? longDate.format(date) : "—";
}

/** Parse `ENG-42` without building issue keys by hand. Returns null for malformed input. */
export function parseIssueKey(value: string): { projectKey: string; number: number } | null {
  const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(value.trim().toUpperCase());
  if (!match) return null;
  return { projectKey: match[1], number: Number(match[2]) };
}

function byWorkspace<T extends { workspaceId: string }>(items: T[], workspaceId: string) {
  return items.filter((item) => item.workspaceId === workspaceId);
}

/** The seeded local workspace/project use demo slugs; map them onto the mock fixtures. */
const SLUG_ALIASES: Record<string, string> = { demo: "acme" };
const KEY_ALIASES: Record<string, string> = { DEMO: "ENG" };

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
    return byWorkspace(PROJECTS, workspaceId).find((item) => item.key === (KEY_ALIASES[key.toUpperCase()] ?? key.toUpperCase()));
  },

  issues: async (workspaceId: string, projectKey?: string): Promise<Issue[]> =>
    byWorkspace(ISSUES, workspaceId).filter(
      (item) => !projectKey || item.projectKey === (KEY_ALIASES[projectKey.toUpperCase()] ?? projectKey.toUpperCase()),
    ),

  issue: async (workspaceId: string, key: string): Promise<Issue | undefined> => {
    const parsed = parseIssueKey(key);
    if (!parsed) return undefined;
    return byWorkspace(ISSUES, workspaceId).find((item) => item.projectKey === parsed.projectKey && item.number === parsed.number);
  },

  spaces: async (workspaceId: string): Promise<Space[]> => byWorkspace(SPACES, workspaceId),

  space: async (workspaceId: string, key: string): Promise<Space | undefined> =>
    byWorkspace(SPACES, workspaceId).find((item) => item.key === key.toUpperCase()),

  pages: async (workspaceId: string, spaceKey?: string): Promise<WikiPage[]> =>
    byWorkspace(PAGES, workspaceId).filter((item) => !spaceKey || item.spaceKey === spaceKey.toUpperCase()),

  page: async (workspaceId: string, spaceKey: string, pageId: string): Promise<WikiPage | undefined> =>
    byWorkspace(PAGES, workspaceId).find((item) => item.spaceKey === spaceKey.toUpperCase() && item.id === pageId),

  pageVersions: async (_pageId: string): Promise<PageVersion[]> =>
    PAGE_VERSIONS.filter((item) => item.id.startsWith("v")).map((version, index) => ({
      ...version,
      content: index === 0 ? PAGES[0].content : version.content,
    })),

  notifications: async (workspaceId: string): Promise<NotificationItem[]> => byWorkspace(NOTIFICATIONS, workspaceId),

  members: async (_workspaceId: string): Promise<Member[]> => MEMBERS,

  invites: async (_workspaceId: string): Promise<Invite[]> => INVITES,

  sessions: async (): Promise<Session[]> => SESSIONS,

  storageFiles: async (_workspaceId: string): Promise<StorageFile[]> => STORAGE_FILES,

  aiUsage: async (_workspaceId: string): Promise<AiUsageDay[]> => AI_USAGE,

  aiSettings: async (_workspaceId: string): Promise<AiSettings> => AI_SETTINGS,

  pendingInvite: async (token: string): Promise<PendingInvite | undefined> => PENDING_INVITES[token],

  tokensUsed: async (_workspaceId: string): Promise<number> => AI_USAGE.reduce((sum, day) => sum + day.tokens, 0),

  storageUsed: async (_workspaceId: string): Promise<number> => STORAGE_FILES.reduce((sum, file) => sum + file.sizeBytes, 0),
};

/** Shape returned by the GET /api/mock/[...path] route. */
export type MockApiResponse<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };
