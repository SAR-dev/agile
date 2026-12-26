import type {
  AdminActivity,
  AdminAuditEntry,
  AdminHealth,
  Announcement,
  Invite,
  Member,
  PendingInvite,
  Session,
  StorageFile,
} from "@/lib/mock/types";
import { PEOPLE } from "./people";
import { WORKSPACES } from "./workspaces";

/** Every fixture row belongs to the first (acme) workspace. */
const WS_ACME = WORKSPACES[0]?.id ?? "ws-acme";

export const MEMBERS: Member[] = PEOPLE.map((person, index) => ({
  workspaceId: WS_ACME,
  person,
  role: index === 0 ? "owner" : "member",
  joinedAt: `2026-0${9 + (index % 2)}-1${index + 1}T09:00:00Z`,
  lastActive: `2026-12-0${6 - (index % 4)}T10:00:00Z`,
}));

export const INVITES: Invite[] = [
  {
    workspaceId: WS_ACME,
    id: "inv-1",
    email: "new.person@example.test",
    role: "member",
    invitedBy: PEOPLE[0],
    sentAt: "2026-12-05T10:00:00Z",
    expiresAt: "2026-12-12T10:00:00Z",
    state: "pending",
  },
  {
    workspaceId: WS_ACME,
    id: "inv-2",
    email: "another@example.test",
    role: "owner",
    invitedBy: PEOPLE[0],
    sentAt: "2026-12-04T10:00:00Z",
    expiresAt: "2026-12-11T10:00:00Z",
    state: "pending",
  },
  {
    workspaceId: WS_ACME,
    id: "inv-3",
    email: "jo@example.test",
    role: "member",
    invitedBy: PEOPLE[1],
    sentAt: "2026-11-20T10:00:00Z",
    expiresAt: "2026-11-27T10:00:00Z",
    state: "accepted",
  },
  {
    workspaceId: WS_ACME,
    id: "inv-4",
    email: "old@example.test",
    role: "member",
    invitedBy: PEOPLE[0],
    sentAt: "2026-11-10T10:00:00Z",
    expiresAt: "2026-11-17T10:00:00Z",
    state: "expired",
  },
];

export const SESSIONS: Session[] = [
  { id: "ses-1", device: "MacBook Pro", browser: "Chrome 141", ip: "203.0.113.12", lastActive: "2026-12-06T11:55:00Z", current: true },
  { id: "ses-2", device: "iPhone 16", browser: "Safari 26", ip: "198.51.100.44", lastActive: "2026-12-05T20:10:00Z", current: false },
  { id: "ses-3", device: "ThinkPad", browser: "Firefox 145", ip: "192.0.2.77", lastActive: "2026-11-28T08:30:00Z", current: false },
];

export const STORAGE_FILES: StorageFile[] = [
  {
    workspaceId: WS_ACME,
    id: "f1",
    name: "login-flow.png",
    sizeBytes: 2_400_000,
    uploader: PEOPLE[0],
    attachedTo: "ENG-42",
    kind: "image",
  },
  {
    workspaceId: WS_ACME,
    id: "f2",
    name: "auth-spec.pdf",
    sizeBytes: 1_100_000,
    uploader: PEOPLE[1],
    attachedTo: "Authentication overview",
    kind: "document",
  },
  {
    workspaceId: WS_ACME,
    id: "f3",
    name: "sprint-12.zip",
    sizeBytes: 5_800_000,
    uploader: PEOPLE[2],
    attachedTo: "ENG-45",
    kind: "archive",
  },
  {
    workspaceId: WS_ACME,
    id: "f4",
    name: "session-table.png",
    sizeBytes: 860_000,
    uploader: PEOPLE[3],
    attachedTo: "ENG-61",
    kind: "image",
  },
];

export const PENDING_INVITES: Record<string, PendingInvite> = {
  "invite-demo-token": {
    token: "invite-demo-token",
    workspace: WORKSPACES[0],
    inviter: PEOPLE[0],
    email: "new.person@example.test",
    state: "valid",
  },
  "invite-expired-token": {
    token: "invite-expired-token",
    workspace: WORKSPACES[0],
    inviter: PEOPLE[0],
    email: "late@example.test",
    state: "expired",
  },
};

export const ADMIN_AUDIT: AdminAuditEntry[] = [
  { id: "audit-1", action: "admin:promote", actor: "CLI", targetType: "user", createdAt: "2026-12-08T09:00:00Z" },
  { id: "audit-2", action: "workspace:archive", actor: PEOPLE[0].name, targetType: "workspace", createdAt: "2026-12-08T10:30:00Z" },
  { id: "audit-3", action: "announcement:create", actor: PEOPLE[0].name, targetType: "announcement", createdAt: "2026-12-08T11:15:00Z" },
];

export const ADMIN_HEALTH: AdminHealth = {
  database: "ok",
  latencyMs: 3,
  storageReachable: true,
  jobsError: null,
  jobs: [
    { name: "email.send", state: "active", count: 0 },
    { name: "webhook.deliver", state: "active", count: 0 },
  ],
  counts: { users: PEOPLE.length, workspaces: WORKSPACES.length, tickets: 12 },
  storageBytes: STORAGE_FILES.reduce((sum, file) => sum + file.sizeBytes, 0),
  lastAdminAction: "2026-12-08T02:00:00Z",
};

export const ADMIN_ACTIVITY: AdminActivity = {
  summary: {
    activeUsers1d: 3,
    activeUsers7d: 5,
    activeUsers30d: 8,
    signIns30d: 42,
    dormantCount: 1,
    dormantUsers: [{ id: PEOPLE[3].id, name: PEOPLE[3].name, email: PEOPLE[3].email, lastLoginAt: null }],
  },
  recentSessions: SESSIONS.map((session, index) => {
    const person = PEOPLE[index % PEOPLE.length];
    return {
      id: session.id,
      userName: person.name,
      userEmail: person.email,
      createdAt: session.lastActive,
      lastSeenAt: session.lastActive,
      userAgent: `${session.device} · ${session.browser}`,
      ip: session.ip,
    };
  }),
  wiki: {
    topPages: [{ title: "Welcome", spaceKey: "DOCS", spaceName: "Documentation", workspaceName: WORKSPACES[0].name, views: 128 }],
    topSpaces: [{ spaceKey: "DOCS", spaceName: "Documentation", workspaceName: WORKSPACES[0].name, views: 128 }],
    neverViewedCount: 1,
    neverViewedPages: [{ title: "Old roadmap", spaceKey: "DOCS", workspaceName: WORKSPACES[0].name, updatedAt: "2026-11-01T09:00:00Z" }],
  },
  content: {
    weeks: [
      { week: "2026-12-07", tickets: 12, comments: 34 },
      { week: "2026-11-30", tickets: 8, comments: 21 },
    ],
    workspaceRanking: WORKSPACES.map((workspace, index) => ({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      archived: false,
      tickets: [42, 17][index] ?? 0,
      members: workspace.memberCount,
    })),
  },
  storage: {
    byWorkspace: WORKSPACES.map((workspace, index) => ({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      usedBytes: index === 0 ? STORAGE_FILES.reduce((sum, file) => sum + file.sizeBytes, 0) : 0,
      quotaBytes: null,
    })),
    largest: STORAGE_FILES.map((file) => ({
      id: file.id,
      filename: file.name,
      workspaceName: WORKSPACES[0].name,
      sizeBytes: file.sizeBytes,
      createdAt: "2026-12-05T10:00:00Z",
    })),
  },
  staleTokens: {
    count: 1,
    tokens: [
      {
        id: "tok-stale-1",
        name: "Old integration",
        tokenPrefix: "agt_demo",
        workspaceName: WORKSPACES[0].name,
        creatorName: PEOPLE[0].name,
        creatorEmail: PEOPLE[0].email,
        createdAt: "2026-08-01T09:00:00Z",
        lastUsedAt: null,
      },
    ],
  },
};

export const ANNOUNCEMENTS: Announcement[] = [
  {
    id: "announcement-1",
    message: "Scheduled maintenance starts at 22:00 UTC.",
    kind: "maintenance",
    active: true,
    endsAt: "2026-12-09T23:00:00Z",
  },
];
