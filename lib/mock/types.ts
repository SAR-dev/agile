import type { IssueType, Priority } from "@/components/ui/issue-meta";
import type { StatusKey } from "@/components/ui/lozenge";

export type Role = "owner" | "member";
export type SystemRole = "user" | "admin";
export type SpaceAccess = "none" | "view" | "edit" | "admin";

export interface Person {
  id: string;
  name: string;
  email: string;
  systemRole?: SystemRole;
}

export interface AdminAuditEntry {
  id: string;
  action: string;
  actor: string;
  targetType: string;
  createdAt: string;
}

export interface AdminHealth {
  database: "ok" | "down";
  latencyMs: number;
  jobs: Record<string, number>;
  storageBytes: number;
  lastBackup: string | null;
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
  state: "active" | "future" | "completed";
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
  lead: Person;
  openIssues: number;
  lastUpdated: string;
  archived: boolean;
  starred: boolean;
  labels: ProjectLabel[];
  sprints: Sprint[];
}

export interface Comment {
  id: string;
  author: Person;
  body: string;
  createdAt: string;
  edited?: boolean;
  deleted?: boolean;
  replies: Comment[];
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
  dueDate?: string;
  createdAt: string;
  updatedAt: string;
  description: string;
  blocked?: boolean;
  childDone: number;
  childTotal: number;
  comments: Comment[];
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
  content: string;
  lastEditor: Person;
  updatedAt: string;
  version: number;
  archived: boolean;
}

export interface PageVersion {
  id: string;
  number: number;
  author: Person;
  createdAt: string;
  message: string;
  content: string;
}

export interface NotificationItem {
  id: string;
  workspaceId: string;
  actor: Person;
  sentence: string;
  target: string;
  targetTitle: string;
  excerpt: string;
  createdAt: string;
  read: boolean;
  kind: "mention" | "assigned" | "reply" | "status" | "page";
}

export interface Member {
  person: Person;
  role: Role;
  joinedAt: string;
  lastActive: string;
}

export interface Invite {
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
