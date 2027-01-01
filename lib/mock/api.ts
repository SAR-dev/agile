import { cardStatusByTicket } from "@/lib/devlinks/card-status";
import { commentReads } from "@/lib/mock/comment-pages";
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
  MEETINGS,
  PROJECT_FIELDS,
  PROJECT_MEMBERS,
  PROJECT_TEMPLATES,
  RELEASES,
  SAVED_FILTERS,
  STATUSES,
  TICKET_TEMPLATES,
  TICKET_TYPES,
  WEBHOOK_DELIVERIES,
  WEBHOOK_SUBSCRIPTIONS,
  WORKLOGS,
} from "@/lib/mock/data/planning";
import { PROJECTS } from "@/lib/mock/data/projects";
import { TICKET_CHECKLISTS, TICKET_DEV_LINKS, TICKET_WATCHERS, TICKETS } from "@/lib/mock/data/tickets";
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
  Component,
  DevLink,
  IntegrationEndpoint,
  Invite,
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
  Ticket,
  TicketTemplate,
  TicketTypeDef,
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
export type {
  ClosedCommentPage,
  Comment,
  CommentPage,
  CommentRepliesPage,
  Person,
  Project,
  Space,
  Ticket,
  WikiPage,
  Workspace,
} from "@/lib/mock/types";
export { parseTicketKey } from "@/lib/utils";

import { highlightTerms, snippetPartsOf } from "@/lib/search/snippet";
import { parseTicketKey } from "@/lib/utils";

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

const ticketFor = (workspaceId: string, key: string): Promise<Ticket | undefined> => mockApi.ticket(workspaceId, key);

export const mockApi = {
  currentUser: async (): Promise<Person> => CURRENT_USER,

  workspaces: async (): Promise<Workspace[]> => WORKSPACES,

  /** Project templates of the workspace (D5). */
  projectTemplates: async (workspaceId: string): Promise<ProjectTemplate[]> => byWorkspace(PROJECT_TEMPLATES, workspaceId),

  workspace: async (slug: string): Promise<Workspace | undefined> => {
    const base = WORKSPACES.find((item) => item.slug === (SLUG_ALIASES[slug] ?? slug));
    if (!base || base.slug === slug) return base;
    return { ...base, slug, name: slug === "demo" ? "Demo Engineering" : base.name, initials: slug.slice(0, 2).toUpperCase() };
  },

  people: async (): Promise<Person[]> => PEOPLE,

  projects: async (workspaceId: string): Promise<Project[]> => byWorkspace(PROJECTS, workspaceId),

  project: async (workspaceId: string, key: string): Promise<Project | undefined> => {
    // Aliased keys (DEMO) resolve to the fixture project and keep its canonical key, so the sidebar,
    // breadcrumbs and ticket keys (ENG-42) read the same on every route.
    return byWorkspace(PROJECTS, workspaceId).find((item) => item.key === projectKey(key));
  },

  tickets: async (workspaceId: string, key?: string): Promise<Ticket[]> => {
    const rows = byWorkspace(TICKETS, workspaceId).filter((item) => !key || item.projectKey === projectKey(key));
    const status = cardStatusByTicket(
      rows.flatMap((item) =>
        (TICKET_DEV_LINKS[item.id] ?? []).map((link) => ({
          ticketId: item.id,
          kind: link.kind,
          state: link.state,
          checks: typeof link.detail?.checks === "string" ? link.detail.checks : null,
          review: typeof link.detail?.review === "string" ? link.detail.review : null,
        })),
      ),
    );
    return rows.map((item) => ({ ...item, gitStatus: status.get(item.id) ?? null }));
  },

  ticket: async (workspaceId: string, key: string): Promise<Ticket | undefined> => {
    const parsed = parseTicketKey(key);
    if (!parsed) return undefined;
    const canonical = projectKey(parsed.projectKey);
    return byWorkspace(TICKETS, workspaceId).find((item) => item.projectKey === canonical && item.number === parsed.number);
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
    counts: { users: number; workspaces: number; tickets: number };
    audit: AdminAuditEntry[];
    health: AdminHealth;
  }> => ({
    counts: { users: PEOPLE.length, workspaces: WORKSPACES.length, tickets: TICKETS.length },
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

  ticketTypes: async (workspaceId: string): Promise<TicketTypeDef[]> => byWorkspace(TICKET_TYPES, workspaceId),

  /** Ticket templates of one project (B3); unknown projects serve an empty list. */
  ticketTemplates: async (workspaceId: string, key: string): Promise<TicketTemplate[]> => {
    const project = await mockApi.project(workspaceId, key);
    return project ? TICKET_TEMPLATES.filter((template) => template.projectKey === project.key) : [];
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

  worklogs: async (workspaceId: string, ticketKey: string): Promise<Worklog[]> => {
    const ticket = await mockApi.ticket(workspaceId, ticketKey);
    return ticket ? WORKLOGS.filter((log) => log.ticketId === ticket.id) : [];
  },

  /** Storage files attached to the ticket (fixtures key `attachedTo` by ticket key, e.g. "ENG-42"). */
  ticketAttachments: async (workspaceId: string, ticketKey: string): Promise<StorageFile[]> => {
    const ticket = await mockApi.ticket(workspaceId, ticketKey);
    if (!ticket) return [];
    const key = `${ticket.projectKey}-${ticket.number}`;
    return STORAGE_FILES.filter((file) => file.attachedTo === key);
  },

  /** Checklist items in display order (B11); unknown tickets serve an empty list. */
  ticketChecklists: async (workspaceId: string, ticketKey: string): Promise<ChecklistItem[]> => {
    const ticket = await mockApi.ticket(workspaceId, ticketKey);
    return ticket ? (TICKET_CHECKLISTS[ticket.id] ?? []) : [];
  },

  /** Dev links for one ticket (G1); unknown tickets serve an empty list. */
  ticketDevLinks: async (workspaceId: string, ticketKey: string): Promise<DevLink[]> => {
    const ticket = await mockApi.ticket(workspaceId, ticketKey);
    return ticket ? (TICKET_DEV_LINKS[ticket.id] ?? []) : [];
  },

  ticketWatchers: async (workspaceId: string, ticketKey: string): Promise<Person[]> => {
    const ticket = await mockApi.ticket(workspaceId, ticketKey);
    return ticket ? (TICKET_WATCHERS[ticket.id] ?? []) : [];
  },

  /** Comment reads: open (with the pinned thread and closed count), closed, and older replies. */
  ...commentReads(ticketFor),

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
    const projectTickets = await mockApi.tickets(workspaceId, key);
    const epics = projectTickets
      .filter((ticket) => ticket.type === "epic")
      .map((epic) => {
        const children = projectTickets.filter((ticket) => ticket.epic === epic.title);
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

  /** Phase 6 dashboard aggregate: my open tickets, active sprints, recent activity, saved views. */
  dashboard: async (workspaceId: string) => ({
    myOpenTickets: byWorkspace(TICKETS, workspaceId).filter(
      (ticket) => ticket.assignee?.id === CURRENT_USER.id && ticket.status !== "done",
    ),
    sprints: byWorkspace(PROJECTS, workspaceId).flatMap((project) =>
      project.sprints.filter((sprint) => sprint.state === "active").map((sprint) => ({ ...sprint, projectKey: project.key })),
    ),
    recentActivity: byWorkspace(NOTIFICATIONS, workspaceId),
    savedViews: byWorkspace(SAVED_FILTERS, workspaceId),
  }),

  /** Phase 5 search: case-insensitive substring over ticket/page titles (JQL-lite keys are not parsed in the mock). */
  search: async (workspaceId: string, q: string) => {
    const needle = q.trim().toLowerCase();
    const tickets = needle
      ? byWorkspace(TICKETS, workspaceId).filter((ticket) =>
          `${ticket.projectKey}-${ticket.number} ${ticket.title}`.toLowerCase().includes(needle),
        )
      : byWorkspace(TICKETS, workspaceId);
    const pages = needle
      ? byWorkspace(PAGES, workspaceId).filter((page) => `${page.title} ${page.snippet}`.toLowerCase().includes(needle))
      : byWorkspace(PAGES, workspaceId);
    const terms = highlightTerms(q.trim());
    return {
      tickets: tickets.map((ticket) => ({ ...ticket, snippetParts: snippetPartsOf(ticket.description, terms) })),
      pages: pages.map((page) => ({ ...page, snippetParts: snippetPartsOf(page.snippet, terms) })),
      ticketTotal: tickets.length,
      pageTotal: pages.length,
    };
  },
};

/** Shape returned by the GET /api/mock/[...path] route. */
export type MockApiResponse<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };
