import {
  ADMIN_ACTIVITY,
  ADMIN_AUDIT,
  ADMIN_HEALTH,
  ANNOUNCEMENTS,
  INVITES,
  MEMBERS,
  PENDING_INVITES,
  SESSIONS,
  STORAGE_FILES,
} from "@/lib/mock/data/admin";
import { COMMENTS, type CommentFixture } from "@/lib/mock/data/comments";
import { ISSUE_CHECKLISTS, ISSUE_DEV_LINKS, ISSUE_WATCHERS, ISSUES } from "@/lib/mock/data/issues";
import { NOTIFICATIONS } from "@/lib/mock/data/notifications";
import { CURRENT_USER, PEOPLE } from "@/lib/mock/data/people";
import {
  ACCESS_REQUESTS,
  API_TOKENS,
  AUTOMATION_RULES,
  AUTOMATION_RUNS,
  BASELINES,
  COMPONENTS,
  INTEGRATION_ENDPOINTS,
  ISSUE_TEMPLATES,
  ISSUE_TYPES,
  MEETINGS,
  PROJECT_FIELDS,
  PROJECT_MEMBERS,
  PROJECT_TEMPLATES,
  RELEASES,
  SAVED_FILTERS,
  STATUSES,
  WEBHOOK_DELIVERIES,
  WEBHOOK_SUBSCRIPTIONS,
  WORKLOGS,
} from "@/lib/mock/data/planning";
import { PROJECTS } from "@/lib/mock/data/projects";
import { PAGE_VERSIONS, PAGES, SPACES, TEMPLATES } from "@/lib/mock/data/wiki";
import { WORKSPACES } from "@/lib/mock/data/workspaces";
import type {
  AdminActivity,
  AdminAuditEntry,
  AdminHealth,
  Announcement,
  ApiTokenInfo,
  AutomationRule,
  AutomationRun,
  Baseline,
  ChecklistItem,
  Comment,
  CommentPage,
  CommentRepliesPage,
  Component,
  DevLink,
  IntegrationEndpoint,
  Invite,
  Issue,
  IssueTemplate,
  IssueTypeDef,
  Meeting,
  Member,
  NotificationItem,
  PageVersion,
  PendingInvite,
  Person,
  Project,
  ProjectAccessRequest,
  ProjectFieldDef,
  ProjectLabel,
  ProjectMember,
  ProjectTemplate,
  Release,
  SavedFilter,
  Session,
  Space,
  Sprint,
  StorageFile,
  WebhookDelivery,
  WebhookSubscription,
  WikiPage,
  WikiTemplate,
  Worklog,
  Workspace,
  WorkspaceStatus,
} from "@/lib/mock/types";

// Formatting and key parsing live with the real code (`lib/format/date`, `lib/utils`);
// the demo re-exports them so fixtures and screens share one implementation.
export { formatDate, formatDateTime } from "@/lib/format/date";
export type { Comment, CommentPage, CommentRepliesPage, Issue, Person, Project, Space, WikiPage, Workspace } from "@/lib/mock/types";
export { parseIssueKey } from "@/lib/utils";

import { highlightTerms, snippetPartsOf } from "@/lib/search/snippet";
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

// Comment pages mirror the real keyset cursor (opaque base64url `{at,id}`) and
// the 20 roots / 20 replies / latest-2 preview window of lib/comments/read-model.ts.
const COMMENTS_PAGE_SIZE = 20;
const REPLIES_PAGE_SIZE = 20;
const REPLIES_PREVIEW = 2;

type MockCursor = { at: string; id: string };

function encodeCommentCursor(cursor: MockCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function decodeCommentCursor(raw: string | null | undefined): MockCursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Record<string, unknown>;
    return typeof parsed.at === "string" && typeof parsed.id === "string" ? { at: parsed.at, id: parsed.id } : null;
  } catch {
    return null;
  }
}

function tuple(comment: Comment): string {
  return `${comment.createdAt}|${comment.id}`;
}

function olderThan<T extends Comment>(items: T[], cursor: MockCursor | null): T[] {
  const bound = cursor ? `${cursor.at}|${cursor.id}` : null;
  return bound ? items.filter((item) => tuple(item) < bound) : items;
}

function descending(a: Comment, b: Comment): number {
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

/** One root with its latest-2 preview, plus an optional deep-linked reply. */
function pageRoot(fixture: CommentFixture, focusReply?: Comment): Comment {
  const { workspaceId: _ws, issueId: _issue, ...comment } = fixture;
  const ordered = [...fixture.replies].sort((a, b) => -descending(a, b));
  const previews = ordered.slice(-REPLIES_PREVIEW);
  const loaded =
    focusReply && !previews.some((reply) => reply.id === focusReply.id)
      ? [focusReply, ...previews].sort((a, b) => -descending(a, b))
      : previews;
  const oldest = previews[0];
  return {
    ...comment,
    replies: loaded,
    replyCount: ordered.length,
    repliesNextCursor: ordered.length > previews.length && oldest ? encodeCommentCursor({ at: oldest.createdAt, id: oldest.id }) : null,
  };
}

export const mockApi = {
  currentUser: async (): Promise<Person> => CURRENT_USER,

  workspaces: async (): Promise<Workspace[]> => WORKSPACES,

  /** Project templates of the workspace (D5). */
  projectTemplates: async (workspaceId: string): Promise<ProjectTemplate[]> => byWorkspace(PROJECT_TEMPLATES, workspaceId),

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

  /** Versions of one page; unknown pages are undefined so the route can 404. */
  pageVersions: async (pageId: string): Promise<PageVersion[] | undefined> => {
    if (!PAGES.some((page) => page.id === pageId)) return undefined;
    return PAGE_VERSIONS.filter((version) => version.pageId === pageId);
  },

  notifications: async (workspaceId: string): Promise<NotificationItem[]> => byWorkspace(NOTIFICATIONS, workspaceId),

  members: async (workspaceId: string): Promise<Member[]> => byWorkspace(MEMBERS, workspaceId),

  invites: async (workspaceId: string): Promise<Invite[]> => byWorkspace(INVITES, workspaceId),

  sessions: async (): Promise<Session[]> => SESSIONS,

  storageFiles: async (workspaceId: string): Promise<StorageFile[]> => byWorkspace(STORAGE_FILES, workspaceId),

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

  /** `/admin/activity`: usage aggregates (active/dormant users, sessions, wiki, content, storage, stale tokens). */
  adminActivity: async (): Promise<AdminActivity> => ADMIN_ACTIVITY,

  adminUsers: async (): Promise<Person[]> => PEOPLE,

  adminWorkspaces: async (): Promise<Workspace[]> => WORKSPACES,

  announcements: async (): Promise<Announcement[]> => ANNOUNCEMENTS,

  storageUsed: async (workspaceId: string): Promise<number> =>
    byWorkspace(STORAGE_FILES, workspaceId).reduce((sum, file) => sum + file.sizeBytes, 0),

  // --- Phases 0–11 planning surface (kept in step with the real API) ---

  statuses: async (workspaceId: string): Promise<WorkspaceStatus[]> => byWorkspace(STATUSES, workspaceId),

  issueTypes: async (workspaceId: string): Promise<IssueTypeDef[]> => byWorkspace(ISSUE_TYPES, workspaceId),

  /** Issue templates of one project (B3); unknown projects serve an empty list. */
  issueTemplates: async (workspaceId: string, key: string): Promise<IssueTemplate[]> => {
    const project = await mockApi.project(workspaceId, key);
    return project ? ISSUE_TEMPLATES.filter((template) => template.projectKey === project.key) : [];
  },

  /**
   * Meetings of one workspace (roadmap P3), tagged or not. `projectKey` narrows to a project tag;
   * an unknown tag serves an empty list. Other workspaces' meetings never appear.
   */
  workspaceMeetings: async (workspaceId: string, projectKey?: string): Promise<Meeting[]> => {
    const inWorkspace = MEETINGS.filter((meeting) => meeting.workspaceId === workspaceId);
    if (projectKey === undefined) return inWorkspace;
    const project = await mockApi.project(workspaceId, projectKey);
    return project ? inWorkspace.filter((meeting) => meeting.projectKey === project.key) : [];
  },

  /** Meetings tagged with one project; unknown projects serve an empty list. */
  meetings: async (workspaceId: string, key: string): Promise<Meeting[]> => mockApi.workspaceMeetings(workspaceId, key),

  /** Baselines of one project (D4); unknown projects serve an empty list. */
  baselines: async (workspaceId: string, key: string): Promise<Baseline[]> => {
    const project = await mockApi.project(workspaceId, key);
    return project ? BASELINES.filter((baseline) => baseline.projectKey === project.key && baseline.workspaceId === workspaceId) : [];
  },

  fields: async (workspaceId: string, key: string): Promise<ProjectFieldDef[]> => {
    const project = await mockApi.project(workspaceId, key);
    return project ? PROJECT_FIELDS.filter((field) => field.projectId === project.id) : [];
  },

  releases: async (workspaceId: string, key?: string): Promise<Release[]> =>
    byWorkspace(RELEASES, workspaceId).filter((release) => !key || release.projectKey === projectKey(key)),

  components: async (workspaceId: string, key?: string): Promise<Component[]> =>
    byWorkspace(COMPONENTS, workspaceId).filter((component) => !key || component.projectKey === projectKey(key)),

  labels: async (workspaceId: string, key: string): Promise<ProjectLabel[]> => {
    const project = await mockApi.project(workspaceId, key);
    return project?.labels ?? [];
  },

  sprints: async (workspaceId: string, key: string): Promise<Sprint[]> => {
    const project = await mockApi.project(workspaceId, key);
    return project?.sprints ?? [];
  },

  projectMembers: async (workspaceId: string, key: string): Promise<ProjectMember[]> =>
    PROJECT_MEMBERS.filter(
      (row) => row.projectKey === projectKey(key) && byWorkspace(PROJECTS, workspaceId).some((p) => p.key === row.projectKey),
    ),

  worklogs: async (workspaceId: string, issueKey: string): Promise<Worklog[]> => {
    const issue = await mockApi.issue(workspaceId, issueKey);
    return issue ? WORKLOGS.filter((log) => log.issueId === issue.id) : [];
  },

  /** Storage files attached to the issue (fixtures key `attachedTo` by issue key, e.g. "ENG-42"). */
  issueAttachments: async (workspaceId: string, issueKey: string): Promise<StorageFile[]> => {
    const issue = await mockApi.issue(workspaceId, issueKey);
    if (!issue) return [];
    const key = `${issue.projectKey}-${issue.number}`;
    return STORAGE_FILES.filter((file) => file.attachedTo === key);
  },

  /** Checklist items in display order (B11); unknown issues serve an empty list. */
  issueChecklists: async (workspaceId: string, issueKey: string): Promise<ChecklistItem[]> => {
    const issue = await mockApi.issue(workspaceId, issueKey);
    return issue ? (ISSUE_CHECKLISTS[issue.id] ?? []) : [];
  },

  /** Dev links for one issue (G1); unknown issues serve an empty list. */
  issueDevLinks: async (workspaceId: string, issueKey: string): Promise<DevLink[]> => {
    const issue = await mockApi.issue(workspaceId, issueKey);
    return issue ? (ISSUE_DEV_LINKS[issue.id] ?? []) : [];
  },

  issueWatchers: async (workspaceId: string, issueKey: string): Promise<Person[]> => {
    const issue = await mockApi.issue(workspaceId, issueKey);
    return issue ? (ISSUE_WATCHERS[issue.id] ?? []) : [];
  },

  /** Newest-first page of comment roots with a keyset cursor (mirrors `listCommentsPageAction`). */
  comments: async (
    workspaceId: string,
    issueKey: string,
    opts: { cursor?: string | null; commentId?: string | null } = {},
  ): Promise<CommentPage | undefined> => {
    const issue = await mockApi.issue(workspaceId, issueKey);
    if (!issue) return undefined;
    const fixtures = COMMENTS.filter((item) => item.workspaceId === workspaceId && item.issueId === issue.id).sort(descending);
    const cursor = decodeCommentCursor(opts.cursor);
    const rows = olderThan(fixtures, cursor);
    const fetched = rows.slice(0, COMMENTS_PAGE_SIZE + 1);
    const hasMore = fetched.length > COMMENTS_PAGE_SIZE;
    const roots = fetched.slice(0, COMMENTS_PAGE_SIZE);

    let focus: CommentPage["focus"] = null;
    let focusReply: Comment | undefined;
    if (opts.commentId) {
      const holder = fixtures.find((item) => item.id === opts.commentId || item.replies.some((reply) => reply.id === opts.commentId));
      if (holder) {
        const reply = holder.replies.find((item) => item.id === opts.commentId);
        focus = { rootId: holder.id, commentId: opts.commentId };
        focusReply = reply;
        if (!roots.some((item) => item.id === holder.id)) {
          roots.push(holder);
          roots.sort(descending);
        }
      }
    }
    const pages = roots.map((item) => pageRoot(item, item.id === focus?.rootId ? focusReply : undefined));
    const last = roots.at(-1);
    return {
      roots: pages,
      nextCursor: hasMore && last ? encodeCommentCursor({ at: last.createdAt, id: last.id }) : null,
      hasMore,
      focus,
    };
  },

  /** Older chunk of one root's replies, ascending (mirrors `listRepliesPageAction`). */
  commentReplies: async (
    workspaceId: string,
    issueKey: string,
    rootId: string,
    opts: { cursor?: string | null } = {},
  ): Promise<CommentRepliesPage | undefined> => {
    const issue = await mockApi.issue(workspaceId, issueKey);
    const fixture = issue && COMMENTS.find((item) => item.workspaceId === workspaceId && item.issueId === issue.id && item.id === rootId);
    if (!fixture) return undefined;
    const rows = [...fixture.replies].sort(descending);
    const fetched = olderThan(rows, decodeCommentCursor(opts.cursor)).slice(0, REPLIES_PAGE_SIZE + 1);
    const hasMore = fetched.length > REPLIES_PAGE_SIZE;
    const chunk = fetched.slice(0, REPLIES_PAGE_SIZE).reverse();
    const oldest = chunk[0];
    return {
      replies: chunk,
      nextCursor: hasMore && oldest ? encodeCommentCursor({ at: oldest.createdAt, id: oldest.id }) : null,
      hasMore,
    };
  },

  templates: async (workspaceId: string): Promise<WikiTemplate[]> => byWorkspace(TEMPLATES, workspaceId),

  /** Inbound integration endpoints (G2); secrets are never exposed. */
  integrations: async (workspaceId: string): Promise<IntegrationEndpoint[]> => byWorkspace(INTEGRATION_ENDPOINTS, workspaceId),

  /** Access requests of one project (E10); unknown projects serve an empty list. */
  accessRequests: async (workspaceId: string, key: string): Promise<ProjectAccessRequest[]> => {
    const project = await mockApi.project(workspaceId, key);
    return project ? ACCESS_REQUESTS.filter((request) => request.projectKey === project.key && request.workspaceId === workspaceId) : [];
  },

  /** Automation run history (A11b). */
  automationRuns: async (workspaceId: string): Promise<AutomationRun[]> => byWorkspace(AUTOMATION_RUNS, workspaceId),

  savedFilters: async (workspaceId: string): Promise<SavedFilter[]> => byWorkspace(SAVED_FILTERS, workspaceId),

  tokens: async (workspaceId: string): Promise<ApiTokenInfo[]> => byWorkspace(API_TOKENS, workspaceId),

  webhooks: async (workspaceId: string): Promise<WebhookSubscription[]> => byWorkspace(WEBHOOK_SUBSCRIPTIONS, workspaceId),

  deliveries: async (workspaceId: string): Promise<WebhookDelivery[]> => byWorkspace(WEBHOOK_DELIVERIES, workspaceId),

  automations: async (workspaceId: string): Promise<AutomationRule[]> => byWorkspace(AUTOMATION_RULES, workspaceId),

  /** Phase 3 roadmap: release bars plus epic child progress derived from the fixtures. */
  roadmap: async (workspaceId: string, key: string) => {
    const projectIssues = await mockApi.issues(workspaceId, key);
    const epics = projectIssues
      .filter((issue) => issue.type === "epic")
      .map((epic) => {
        const children = projectIssues.filter((issue) => issue.epic === epic.title);
        return {
          id: epic.id,
          key: `${epic.projectKey}-${epic.number}`,
          title: epic.title,
          done: children.filter((child) => child.status === "done").length,
          total: children.length,
        };
      });
    return { releases: await mockApi.releases(workspaceId, key), epics };
  },

  /** Phase 6 dashboard aggregate: my open issues, active sprints, recent activity, saved views. */
  dashboard: async (workspaceId: string) => ({
    myOpenIssues: byWorkspace(ISSUES, workspaceId).filter((issue) => issue.assignee?.id === CURRENT_USER.id && issue.status !== "done"),
    sprints: byWorkspace(PROJECTS, workspaceId).flatMap((project) =>
      project.sprints.filter((sprint) => sprint.state === "active").map((sprint) => ({ ...sprint, projectKey: project.key })),
    ),
    recentActivity: byWorkspace(NOTIFICATIONS, workspaceId),
    savedViews: byWorkspace(SAVED_FILTERS, workspaceId),
  }),

  /** Phase 5 search: case-insensitive substring over issue/page titles (JQL-lite keys are not parsed in the mock). */
  search: async (workspaceId: string, q: string) => {
    const needle = q.trim().toLowerCase();
    const issues = needle
      ? byWorkspace(ISSUES, workspaceId).filter((issue) =>
          `${issue.projectKey}-${issue.number} ${issue.title}`.toLowerCase().includes(needle),
        )
      : byWorkspace(ISSUES, workspaceId);
    const pages = needle
      ? byWorkspace(PAGES, workspaceId).filter((page) => `${page.title} ${page.snippet}`.toLowerCase().includes(needle))
      : byWorkspace(PAGES, workspaceId);
    const terms = highlightTerms(q.trim());
    return {
      issues: issues.map((issue) => ({ ...issue, snippetParts: snippetPartsOf(issue.description, terms) })),
      pages: pages.map((page) => ({ ...page, snippetParts: snippetPartsOf(page.snippet, terms) })),
      issueTotal: issues.length,
      pageTotal: pages.length,
    };
  },
};

/** Shape returned by the GET /api/mock/[...path] route. */
export type MockApiResponse<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };
