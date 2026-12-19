import type { IssueType, Priority } from "@/components/ui/issue-meta";
import type { StatusKey } from "@/components/ui/lozenge";
import type { SystemHealth } from "@/lib/admin/health";

export type Role = "owner" | "member";
export type SystemRole = "user" | "admin";
export type SpaceAccess = "none" | "view" | "edit" | "admin";

export interface Person {
  id: string;
  name: string;
  email: string;
  /** Mock fixtures have no uploads, so this is null; the real API serves `/api/users/<id>/avatar`. */
  avatarUrl?: string | null;
  systemRole?: SystemRole;
}

export interface AdminAuditEntry {
  id: string;
  action: string;
  actor: string;
  targetType: string;
  createdAt: string;
}

/** Mirrors `SystemHealth` in lib/admin/health (kept in step by satisfies in the fixture). */
export type AdminHealth = SystemHealth;

/** Mirrors `lib/admin/activity.ts` return shapes (dates as ISO strings). */
export interface AdminActivitySummary {
  activeUsers1d: number;
  activeUsers7d: number;
  activeUsers30d: number;
  signIns30d: number;
  dormantCount: number;
  dormantUsers: { id: string; name: string; email: string; lastLoginAt: string | null }[];
}

export interface AdminRecentSession {
  id: string;
  userName: string;
  userEmail: string;
  createdAt: string;
  lastSeenAt: string | null;
  userAgent: string | null;
  ip: string | null;
}

export interface AdminWikiActivity {
  topPages: { title: string; spaceKey: string; spaceName: string; workspaceName: string; views: number }[];
  topSpaces: { spaceKey: string; spaceName: string; workspaceName: string; views: number }[];
  neverViewedCount: number;
  neverViewedPages: { title: string; spaceKey: string; workspaceName: string; updatedAt: string }[];
}

export interface AdminContentActivity {
  weeks: { week: string; issues: number; comments: number }[];
  workspaceRanking: { id: string; name: string; slug: string; archived: boolean; issues: number; members: number }[];
}

export interface AdminStorageActivity {
  byWorkspace: { id: string; name: string; slug: string; usedBytes: number; quotaBytes: number | null }[];
  largest: { id: string; filename: string; workspaceName: string; sizeBytes: number; createdAt: string }[];
}

export interface AdminStaleToken {
  id: string;
  name: string;
  tokenPrefix: string;
  workspaceName: string;
  creatorName: string;
  creatorEmail: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface AdminActivity {
  summary: AdminActivitySummary;
  recentSessions: AdminRecentSession[];
  wiki: AdminWikiActivity;
  content: AdminContentActivity;
  storage: AdminStorageActivity;
  staleTokens: { count: number; tokens: AdminStaleToken[] };
}

export interface Announcement {
  id: string;
  message: string;
  kind: "info" | "warning" | "maintenance";
  active: boolean;
  endsAt: string | null;
}

export interface Workspace {
  id: string;
  slug: string;
  name: string;
  initials: string;
  role: Role;
  memberCount: number;
  description: string;
}

export interface Sprint {
  id: string;
  name: string;
  state: "active" | "planned" | "completed";
  startsOn: string;
  endsOn: string;
  goal: string;
  pointsCommitted: number;
  pointsCompleted: number;
  issueCount: number;
  daysLeft: number;
}

export interface ProjectLabel {
  id: string;
  name: string;
  tone: "neutral" | "progress" | "done" | "danger";
}

export interface Project {
  id: string;
  workspaceId: string;
  key: string;
  name: string;
  description: string;
  iconKey: string | null;
  lead: Person;
  cycleEnabled: boolean;
  cycleWeeks: number;
  openIssues: number;
  lastUpdated: string;
  archived: boolean;
  starred: boolean;
  labels: ProjectLabel[];
  sprints: Sprint[];
}

/** Mirrors `CommentData` in lib/comments/types.ts (client discussion shape). */
export interface Comment {
  id: string;
  author: Person;
  body: string;
  createdAt: string;
  edited?: boolean;
  deleted?: boolean;
  editedAt?: string | null;
  deletedAt?: string | null;
  reactions?: { emoji: string; count: number; reacted?: boolean }[];
  attachments?: {
    id: string;
    name: string;
    size: number;
    kind: "image" | "file";
    downloadUrl: string;
    previewUrl?: string;
    processingStatus?: "queued" | "processing" | "failed";
  }[];
  replies: Comment[];
  replyCount?: number;
  repliesNextCursor?: string | null;
}

/** Mirrors `CommentFocus` in lib/comments/types.ts. */
export interface CommentFocus {
  rootId: string;
  commentId: string;
}

/** Mirrors the root-page result of `listCommentsPageAction`. */
export interface CommentPage {
  roots: Comment[];
  nextCursor: string | null;
  hasMore: boolean;
  focus: CommentFocus | null;
}

/** Mirrors the reply-page result of `listRepliesPageAction`. */
export interface CommentRepliesPage {
  replies: Comment[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface Issue {
  id: string;
  workspaceId: string;
  projectKey: string;
  number: number;
  title: string;
  type: IssueType;
  status: StatusKey;
  priority: Priority;
  assignee?: Person;
  reporter: Person;
  points: number;
  labels: string[];
  epic?: string;
  sprintId?: string;
  /** Planned start (ISO date), mirroring `IssueSummary.startDate` in lib/issues/types. */
  startDate?: string;
  dueDate?: string;
  createdAt: string;
  updatedAt: string;
  description: string;
  /** Highlight parts for the search snippet, mirroring `IssueHit.snippetParts`. */
  snippetParts?: { text: string; highlight: boolean; offset: number }[];
  blocked?: boolean;
  childDone: number;
  childTotal: number;
  /** Checklist rollup (B11), mirroring `IssueSummary` in lib/issues/types. */
  checklistDone: number;
  checklistTotal: number;
  comments: Comment[];
  releaseId?: string;
  componentId?: string;
  /** Custom field values by field id (Phase 2). */
  customFields?: Record<string, unknown>;
  /** Meeting this issue was created from (idea D), mirroring `IssueDetail.meeting`. */
  meeting?: { id: string; title: string; archived: boolean } | null;
}

export interface WorkspaceStatus {
  id: string;
  workspaceId: string;
  key: string;
  name: string;
  category: "todo" | "doing" | "done";
  color: string;
  rank: string | null;
  archived: boolean;
}

export interface IssueTypeDef {
  id: string;
  workspaceId: string;
  key: string;
  name: string;
  color: string;
  parentRule: "none" | "epic_child" | "subtask" | "any";
  rank: string | null;
  archived: boolean;
}

export interface ProjectFieldDef {
  id: string;
  projectId: string;
  key: string;
  label: string;
  kind: "text" | "number" | "select" | "user" | "date" | "checkbox";
  required: boolean;
  options: string[] | null;
  rank: string | null;
  archived: boolean;
}

export interface Release {
  id: string;
  workspaceId: string;
  projectKey: string;
  name: string;
  state: "planned" | "active" | "released" | "archived";
  startDate: string | null;
  releaseDate: string | null;
}

export interface Component {
  id: string;
  workspaceId: string;
  projectKey: string;
  name: string;
  lead?: Person;
}

/** One checklist item (B11), mirroring `ChecklistItemView` in lib/issues/types. */
export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

/** Issue template (B3), mirroring `IssueTemplateView` in lib/issues/templates. */
export interface IssueTemplate {
  id: string;
  workspaceId: string;
  projectKey: string;
  name: string;
  typeKey: string;
  title: string;
  description: string;
  checklist: ChecklistItem[];
  subtasks: { title: string; checklist: ChecklistItem[] }[];
  isDefault: boolean;
}

/** Project access request (E10), mirroring `AccessRequestView` in lib/projects/access-requests. */
export interface ProjectAccessRequest {
  id: string;
  workspaceId: string;
  projectKey: string;
  userName: string;
  message: string | null;
  status: "pending" | "approved" | "declined";
  createdAt: string;
}

/** Inbound integration endpoint (G2), mirroring `IntegrationEndpointView` (secret never exposed). */
export interface IntegrationEndpoint {
  id: string;
  workspaceId: string;
  provider: string;
  name: string;
  enabled: boolean;
  lastReceivedAt: string | null;
  createdAt: string;
}

/** External dev link (G1), mirroring `DevLinkView` in lib/devlinks/service. */
export interface DevLink {
  id: string;
  provider: string;
  kind: "branch" | "pr" | "mr" | "commit" | "deployment";
  title: string;
  url: string | null;
  state: string;
  issueKey: string;
  lastSeenAt: string;
  createdAt: string;
}

/** Project meeting (roadmap P3), mirroring `MeetingListItemView` in lib/meetings/types. */
export interface Meeting {
  id: string;
  workspaceId: string;
  projectKey: string;
  title: string;
  meetingDate: string;
  agenda: { pageId: string; spaceKey: string; title: string; canEdit: boolean } | null;
  agendaState: "ok" | "restricted" | "missing";
  startsAt: string | null;
  durationMinutes: number | null;
  location: string | null;
  videoUrl: string | null;
  kind: "standup" | "planning" | "retro" | "review" | "other";
  archivedAt: string | null;
  attendees: { id: string; name: string }[];
  actionItemCount: number;
  openActionItemCount: number;
  /** Ready files attached to the meeting. */
  attachmentCount: number;
}

/** Baseline snapshot (D4), mirroring `BaselineView` in lib/issues/baselines. */
export interface Baseline {
  id: string;
  workspaceId: string;
  projectKey: string;
  name: string;
  itemCount: number;
  createdAt: string;
}

/** Project template (D5), mirroring `ProjectTemplateView` in lib/projects/templates. */
export interface ProjectTemplate {
  id: string;
  workspaceId: string;
  name: string;
  fieldCount: number;
  labelCount: number;
  componentCount: number;
  releaseCount: number;
  createdAt: string;
}

export interface Worklog {
  id: string;
  issueId: string;
  author: Person;
  minutes: number;
  startedOn: string;
  comment: string;
  createdAt: string;
}

export interface SavedFilter {
  id: string;
  workspaceId: string;
  label: string;
  chips: string[];
  query: string;
  params: Record<string, string>;
  projectKey: string | null;
  shared: boolean;
  mine: boolean;
}

export interface ApiTokenInfo {
  id: string;
  workspaceId: string;
  name: string;
  /** Display prefix only — the mock never holds usable tokens. */
  prefix: string;
  scopes: ("read" | "write")[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface WebhookSubscription {
  id: string;
  workspaceId: string;
  url: string;
  events: string[];
  createdBy: Person;
  createdAt: string;
}

export interface WebhookDelivery {
  id: string;
  workspaceId: string;
  subscriptionId: string;
  event: string;
  status: "pending" | "delivered" | "failed";
  attempts: number;
  lastStatusCode: number | null;
  lastError: string | null;
  createdAt: string;
}

export interface AutomationRule {
  id: string;
  workspaceId: string;
  name: string;
  trigger: string;
  conditions: Record<string, unknown>[];
  actions: Record<string, unknown>[];
  enabled: boolean;
  createdBy: Person;
  createdAt: string;
  /** Schedule-run bookkeeping (B4), mirroring `RuleView` in lib/automations/service. */
  lastRunAt: string | null;
  nextRunAt: string | null;
}

/** Automation run log row (A11b), mirroring `AutomationRunView` in lib/automations/runs. */
export interface AutomationRun {
  id: string;
  workspaceId: string;
  ruleName: string;
  trigger: string;
  issueKey: string | null;
  status: string;
  detail: Record<string, unknown>;
  createdAt: string;
}

export interface ProjectMember {
  projectKey: string;
  person: Person;
  role: "lead" | "member" | "viewer";
}

export interface Space {
  id: string;
  workspaceId: string;
  key: string;
  name: string;
  description: string;
  pageCount: number;
  lastUpdated: string;
  defaultAccess: SpaceAccess;
  starred: boolean;
  access: Record<string, SpaceAccess>;
}

export interface WikiPage {
  id: string;
  workspaceId: string;
  spaceKey: string;
  title: string;
  parentId?: string;
  path: string;
  snippet: string;
  /** Highlight parts for `snippet`, mirroring `PageHit.snippetParts` in lib/search/service. */
  snippetParts?: { text: string; highlight: boolean; offset: number }[];
  content: string;
  lastEditor: Person;
  updatedAt: string;
  version: number;
  archived: boolean;
  /** Ownership/verification (C1), mirroring PageView fields. */
  ownerName?: string | null;
  verifiedAt?: string | null;
  reviewDueOn?: string | null;
  verificationState?: "verified" | "review-due" | "stale" | "unverified";
}

export interface PageVersion {
  pageId: string;
  id: string;
  number: number;
  author: Person;
  createdAt: string;
  message: string;
  content: string;
}

/** Mirrors `NotificationView` (lib/notifications/types) plus the mock-only workspace scope used for filtering. */
export type NotificationItem = import("@/lib/notifications/types").NotificationView & { workspaceId: string };

/** Mirrors `TemplateView` in lib/wiki/types (contentJson kept for shape parity). */
export interface WikiTemplate {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  isBuiltin: boolean;
  contentJson: Record<string, unknown> | null;
  createdAt: string;
}

export interface Member {
  workspaceId: string;
  person: Person;
  role: Role;
  joinedAt: string;
  lastActive: string;
}

export interface Invite {
  workspaceId: string;
  id: string;
  email: string;
  role: Role;
  invitedBy: Person;
  sentAt: string;
  expiresAt: string;
  state: "pending" | "accepted" | "revoked" | "expired";
}

export interface Session {
  id: string;
  device: string;
  browser: string;
  ip: string;
  lastActive: string;
  current: boolean;
}

export interface StorageFile {
  workspaceId: string;
  id: string;
  name: string;
  sizeBytes: number;
  uploader: Person;
  attachedTo: string;
  kind: "image" | "document" | "archive";
}

export interface PendingInvite {
  token: string;
  workspace: Workspace;
  inviter: Person;
  email: string;
  state: "valid" | "expired" | "revoked" | "accepted";
}
