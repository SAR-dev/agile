import type {
  ApiTokenInfo,
  AutomationRule,
  AutomationRun,
  Baseline,
  Component,
  IntegrationEndpoint,
  Meeting,
  ProjectAccessRequest,
  ProjectFieldDef,
  ProjectMember,
  ProjectTemplate,
  Release,
  SavedFilter,
  TicketTemplate,
  TicketTypeDef,
  WebhookDelivery,
  WebhookSubscription,
  Worklog,
  WorkspaceStatus,
} from "@/lib/mock/types";
import { PEOPLE } from "./people";

/** Phase 1: workspace statuses (category drives boards/reporting). */
export const STATUSES: WorkspaceStatus[] = [
  { id: "st-todo", workspaceId: "ws-acme", key: "todo", name: "To do", category: "todo", color: "todo", rank: "a0", archived: false },
  {
    id: "st-progress",
    workspaceId: "ws-acme",
    key: "in_progress",
    name: "In progress",
    category: "doing",
    color: "progress",
    rank: "a1",
    archived: false,
  },
  {
    id: "st-review",
    workspaceId: "ws-acme",
    key: "in_review",
    name: "In review",
    category: "doing",
    color: "progress",
    rank: "a2",
    archived: false,
  },
  { id: "st-done", workspaceId: "ws-acme", key: "done", name: "Done", category: "done", color: "done", rank: "a3", archived: false },
];

/** Phase 2: configurable ticket types with parent rules. */
export const TICKET_TYPES: TicketTypeDef[] = [
  { id: "it-epic", workspaceId: "ws-acme", key: "epic", name: "Epic", color: "epic", parentRule: "none", rank: "a0", archived: false },
  {
    id: "it-story",
    workspaceId: "ws-acme",
    key: "story",
    name: "Story",
    color: "story",
    parentRule: "epic_child",
    rank: "a1",
    archived: false,
  },
  {
    id: "it-task",
    workspaceId: "ws-acme",
    key: "task",
    name: "Task",
    color: "task",
    parentRule: "epic_child",
    rank: "a2",
    archived: false,
  },
  { id: "it-bug", workspaceId: "ws-acme", key: "bug", name: "Bug", color: "bug", parentRule: "epic_child", rank: "a3", archived: false },
  {
    id: "it-subtask",
    workspaceId: "ws-acme",
    key: "subtask",
    name: "Subtask",
    color: "task",
    parentRule: "subtask",
    rank: "a4",
    archived: false,
  },
];

/** Phase 2: per-project custom fields (ENG = p-eng). */
export const PROJECT_FIELDS: ProjectFieldDef[] = [
  {
    id: "f-severity",
    projectId: "p-eng",
    key: "severity",
    label: "Severity",
    kind: "select",
    required: false,
    options: ["Low", "Medium", "High"],
    rank: "a0",
    archived: false,
  },
  {
    id: "f-reviewer",
    projectId: "p-eng",
    key: "reviewer",
    label: "Reviewer",
    kind: "user",
    required: true,
    options: null,
    rank: "a1",
    archived: false,
  },
];

/** Phase 3: releases and components. */
export const RELEASES: Release[] = [
  {
    id: "rel-1.0",
    workspaceId: "ws-acme",
    projectKey: "ENG",
    name: "v1.0 Launch",
    state: "active",
    startDate: "2026-12-01",
    releaseDate: "2026-12-20",
  },
  {
    id: "rel-1.1",
    workspaceId: "ws-acme",
    projectKey: "ENG",
    name: "v1.1",
    state: "planned",
    startDate: "2027-01-05",
    releaseDate: "2027-01-30",
  },
];

export const COMPONENTS: Component[] = [
  { id: "cmp-auth", workspaceId: "ws-acme", projectKey: "ENG", name: "Authentication", lead: PEOPLE[1] },
  { id: "cmp-billing", workspaceId: "ws-acme", projectKey: "ENG", name: "Billing", lead: PEOPLE[2] },
];

/** Ticket templates (B3) per project; checklists carry display ids like real items. */
export const TICKET_TEMPLATES: TicketTemplate[] = [
  {
    id: "it-bug",
    workspaceId: "ws-acme",
    projectKey: "ENG",
    name: "Bug report",
    typeKey: "bug",
    title: "",
    description: "Steps to reproduce:\n\nExpected:\n\nActual:",
    checklist: [
      { id: "it-bug-1", label: "Reproduced locally", done: false },
      { id: "it-bug-2", label: "Regression test added", done: false },
    ],
    subtasks: [{ title: "Write up the fix notes", checklist: [] }],
    isDefault: true,
  },
];

/** Workspace meetings (roadmap P3); `projectKey` is an optional tag, null for untagged ones. */
export const MEETINGS: Meeting[] = [
  {
    id: "mt-1",
    workspaceId: "ws-acme",
    projectKey: "ENG",
    title: "Sprint planning",
    meetingDate: "2026-12-16",
    agenda: { pageId: "pg-1", spaceKey: "AUTH", title: "Authentication overview", canEdit: false },
    agendaState: "ok",
    startsAt: null,
    durationMinutes: null,
    location: null,
    place: { id: "place-1", name: "Room 4", archived: false },
    videoUrl: null,
    kind: "planning",
    archivedAt: null,
    attendees: [
      { id: "u1", name: "Rafi Sayed" },
      { id: "u2", name: "Ana Novak" },
    ],
    actionItemCount: 2,
    openActionItemCount: 1,
    attachmentCount: 2,
  },
  {
    id: "mt-2",
    workspaceId: "ws-acme",
    projectKey: "ENG",
    title: "Release check-in",
    meetingDate: "2026-12-12",
    agenda: null,
    agendaState: "missing",
    startsAt: "2026-12-12T15:00:00.000Z",
    durationMinutes: 30,
    location: null,
    place: null,
    videoUrl: null,
    kind: "review",
    archivedAt: null,
    attendees: [{ id: "u2", name: "Ana Novak" }],
    actionItemCount: 0,
    openActionItemCount: 0,
    attachmentCount: 0,
  },
  {
    id: "mt-3",
    workspaceId: "ws-acme",
    projectKey: null,
    title: "All-hands",
    meetingDate: "2026-12-18",
    agenda: null,
    agendaState: "missing",
    startsAt: null,
    durationMinutes: null,
    location: null,
    place: null,
    videoUrl: null,
    kind: "other",
    archivedAt: null,
    attendees: [
      { id: "u1", name: "Rafi Sayed" },
      { id: "u2", name: "Ana Novak" },
    ],
    actionItemCount: 0,
    openActionItemCount: 0,
    attachmentCount: 0,
  },
];

export const BASELINES: Baseline[] = [
  {
    id: "bl-1",
    workspaceId: "ws-acme",
    projectKey: "ENG",
    name: "Monday scope",
    itemCount: 3,
    createdAt: "2026-12-07T09:00:00Z",
  },
];

/** Project templates (D5) per workspace. */
export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: "pt-1",
    workspaceId: "ws-acme",
    name: "Standard project",
    fieldCount: 2,
    labelCount: 3,
    componentCount: 2,
    releaseCount: 1,
    createdAt: "2026-11-20T09:00:00Z",
  },
];

/** Project access requests (E10) per project. */
export const ACCESS_REQUESTS: ProjectAccessRequest[] = [
  {
    id: "ar-q1",
    workspaceId: "ws-acme",
    projectKey: "ENG",
    userName: "Mina Park",
    message: "I own the billing epic in this project",
    status: "pending",
    createdAt: "2026-12-06T10:00:00Z",
  },
];

/** Inbound integration endpoints (G2) per workspace; secrets are never fixture data. */
export const INTEGRATION_ENDPOINTS: IntegrationEndpoint[] = [
  {
    id: "ie-1",
    workspaceId: "ws-acme",
    provider: "github",
    name: "Main repo",
    enabled: true,
    lastReceivedAt: "2026-12-06T11:00:00Z",
    createdAt: "2026-11-20T09:00:00Z",
  },
];

/** Phase 4: worklogs keyed by ticket id. */
export const WORKLOGS: Worklog[] = [
  {
    id: "w-1",
    ticketId: "i-42",
    author: PEOPLE[0],
    minutes: 90,
    startedOn: "2026-12-05",
    comment: "OTP boxes",
    createdAt: "2026-12-05T10:00:00Z",
  },
  {
    id: "w-2",
    ticketId: "i-42",
    author: PEOPLE[2],
    minutes: 45,
    startedOn: "2026-12-06",
    comment: "Paste handling",
    createdAt: "2026-12-06T11:00:00Z",
  },
];

/** Phase 0/5: saved filters (own + shared). */
export const SAVED_FILTERS: SavedFilter[] = [
  {
    id: "sf-1",
    workspaceId: "ws-acme",
    projectKey: "ENG",
    label: "My open tickets",
    chips: ["mine", "open"],
    query: "",
    params: { assignee: "me", open: "1" },
    shared: false,
    mine: true,
  },
  {
    id: "sf-2",
    workspaceId: "ws-acme",
    projectKey: "ENG",
    label: "Team bugs",
    chips: ["bug"],
    query: "",
    params: { type: "bug" },
    shared: true,
    mine: false,
  },
  {
    id: "sf-3",
    workspaceId: "ws-acme",
    projectKey: null,
    label: "Login search",
    chips: [],
    query: "login",
    params: { q: "login", sort: "updated" },
    shared: false,
    mine: true,
  },
];

/** Phase 7: token metadata only (prefixes, never usable secrets). */
export const API_TOKENS: ApiTokenInfo[] = [
  {
    id: "tok-1",
    workspaceId: "ws-acme",
    name: "ci",
    prefix: "agt_demo1234",
    scopes: ["read", "write"],
    lastUsedAt: "2026-12-06T09:00:00Z",
    revokedAt: null,
    expiresAt: "2027-01-30T09:00:00Z",
    createdAt: "2026-11-01T09:00:00Z",
  },
  {
    id: "tok-2",
    workspaceId: "ws-acme",
    name: "reports",
    prefix: "agt_demo5678",
    scopes: ["read"],
    lastUsedAt: null,
    revokedAt: "2026-12-01T09:00:00Z",
    expiresAt: "2027-02-13T09:00:00Z",
    createdAt: "2026-11-15T09:00:00Z",
  },
];

/** Phase 8: webhook subscriptions + deliveries, automation rules. */
export const WEBHOOK_SUBSCRIPTIONS: WebhookSubscription[] = [
  {
    id: "wh-1",
    workspaceId: "ws-acme",
    url: "https://example.com/hooks/agile",
    events: ["ticket.created", "ticket.status_changed"],
    createdBy: PEOPLE[0],
    createdAt: "2026-11-20T09:00:00Z",
  },
];

export const WEBHOOK_DELIVERIES: WebhookDelivery[] = [
  {
    id: "wd-1",
    workspaceId: "ws-acme",
    subscriptionId: "wh-1",
    event: "ticket.created",
    status: "delivered",
    attempts: 1,
    lastStatusCode: 200,
    lastError: null,
    createdAt: "2026-12-06T09:05:00Z",
  },
  {
    id: "wd-2",
    workspaceId: "ws-acme",
    subscriptionId: "wh-1",
    event: "ticket.status_changed",
    status: "failed",
    attempts: 5,
    lastStatusCode: 500,
    lastError: "HTTP 500",
    createdAt: "2026-12-06T10:05:00Z",
  },
];

export const AUTOMATION_RULES: AutomationRule[] = [
  {
    id: "ar-1",
    workspaceId: "ws-acme",
    name: "Bugs are high priority",
    trigger: "ticket.created",
    conditions: [{ field: "type", op: "eq", value: "bug" }],
    actions: [{ type: "set_field", field: "priority", value: "high" }],
    enabled: true,
    actorId: null,
    projectId: null,
    disabledReason: null,
    createdBy: PEOPLE[0],
    createdAt: "2026-11-25T09:00:00Z",
    lastRunAt: null,
    nextRunAt: null,
  },
  {
    id: "ar-2",
    workspaceId: "ws-acme",
    name: "Recurring: Bug report",
    trigger: "schedule",
    conditions: [
      {
        field: "schedule",
        op: "eq",
        value: { cadence: "weekly", weekdays: [1], monthDay: 1, startDate: "2026-12-14" },
      },
    ],
    actions: [{ type: "create_from_template", templateId: "it-bug" }],
    enabled: true,
    actorId: null,
    projectId: null,
    disabledReason: null,
    createdBy: PEOPLE[0],
    createdAt: "2026-12-01T09:00:00Z",
    lastRunAt: "2026-12-07T05:05:00Z",
    nextRunAt: "2026-12-14T00:00:00Z",
  },
  {
    id: "ar-3",
    workspaceId: "ws-acme",
    name: "Start work",
    trigger: "manual",
    conditions: [],
    actions: [{ type: "set_status", status: "in_progress" }],
    enabled: true,
    actorId: null,
    projectId: null,
    disabledReason: null,
    createdBy: PEOPLE[0],
    createdAt: "2026-12-02T09:00:00Z",
    lastRunAt: null,
    nextRunAt: null,
  },
  {
    id: "ar-4",
    workspaceId: "ws-acme",
    name: "Urgent work reaches subtasks",
    trigger: "ticket.status_changed",
    conditions: [
      {
        any: [
          { field: "priority", op: "eq", value: "highest" },
          { field: "label", op: "eq", value: "urgent" },
        ],
      },
    ],
    actions: [{ type: "for_each", target: "subtasks", actions: [{ type: "set_field", field: "priority", value: "highest" }] }],
    enabled: false,
    actorId: null,
    projectId: null,
    disabledReason: null,
    createdBy: PEOPLE[0],
    createdAt: "2026-12-03T09:00:00Z",
    lastRunAt: null,
    nextRunAt: null,
  },
];

/** Automation run history (A11b), newest first. */
export const AUTOMATION_RUNS: AutomationRun[] = [
  {
    id: "run-1",
    workspaceId: "ws-acme",
    ruleName: "Bugs are high priority",
    trigger: "ticket.created",
    ticketKey: "ENG-43",
    status: "succeeded",
    detail: { actions: [{ type: "set_field", ok: true }] },
    createdAt: "2026-12-01T09:00:00Z",
  },
];

/** Phase 11: ENG is restricted to the listed members. */
export const PROJECT_MEMBERS: ProjectMember[] = [
  { projectKey: "ENG", person: PEOPLE[0], role: "lead" },
  { projectKey: "ENG", person: PEOPLE[1], role: "member" },
  { projectKey: "ENG", person: PEOPLE[2], role: "viewer" },
];
