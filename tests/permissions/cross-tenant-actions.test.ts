import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as admin from "@/app/actions/admin";
import * as attachments from "@/app/actions/attachments";
import * as comments from "@/app/actions/comments";
import * as invites from "@/app/actions/invites";
import * as notifications from "@/app/actions/notifications";
import * as projects from "@/app/actions/projects";
import * as palette from "@/app/actions/search";
import * as sprints from "@/app/actions/sprints";
import * as tickets from "@/app/actions/tickets";
import * as wikiComments from "@/app/actions/wiki-comments";
import * as wikiPages from "@/app/actions/wiki-pages";
import * as wikiSpaces from "@/app/actions/wiki-spaces";

const wiki = { ...wikiSpaces, ...wikiPages, ...wikiComments };

import * as workspaces from "@/app/actions/workspaces";
import { db } from "@/db/index";
import { labels as labelTable } from "@/db/schema/projects";
import { sprints as sprintTable } from "@/db/schema/sprints";
import { tickets as ticketTable } from "@/db/schema/tickets";
import { pages as pageTable, spaces as spaceTable } from "@/db/schema/wiki";
import { workspaces as workspaceTable } from "@/db/schema/workspaces";
import type { ActionResult } from "@/lib/action-result";
import { type CrossTenant, setupCrossTenant } from "../factories/cross-tenant";
import { resetTestDb } from "../factories/test-db";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("pg-boss", () => ({
  default: class {
    async start() {}
    async send() {}
  },
}));
vi.mock("@/lib/email", () => ({
  sendInviteEmail: async () => undefined,
  sendLoginCodeEmail: async () => undefined,
  sendNotificationEmail: async () => undefined,
  sendTestEmail: async () => undefined,
}));

let s: CrossTenant;

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
  s = await setupCrossTenant();
  for (const [name, value] of s.jar) state.jar.set(name, value);
});

type Probe = [string, () => Promise<ActionResult<unknown>>];

/** Run probes sequentially so a failure is attributed to the right action. */
async function denied(label: string, call: () => Promise<ActionResult<unknown>>): Promise<void> {
  const result = await call();
  expect(result.ok, `${label} unexpectedly succeeded`).toBe(false);
  if (!result.ok) expect(["not_found", "forbidden", "validation"], `${label} returned ${result.error.code}`).toContain(result.error.code);
}

const A = () => s.workspaceA.id;
const B = () => s.workspaceB.id;
const BSLUG = () => s.workspaceB.slug;
const BKEY = "FOREIGN";
const BPAGE = () => s.pageB.id;

describe("K8: ticket actions reject ids from workspace B", () => {
  it("rejects reads and mutations of a foreign ticket key", async () => {
    await denied("getTicketView", () => tickets.getTicketViewAction({ workspaceId: A(), key: "BBB-1" }));
    await denied("updateTicket", () => tickets.updateTicketAction({ workspaceId: A(), key: "BBB-1", title: "Hacked" }));
    await denied("setStatus", () => tickets.setTicketStatusAction({ workspaceId: A(), key: "BBB-1", status: "done" }));
    await denied("archive", () => tickets.archiveTicketAction({ workspaceId: A(), key: "BBB-1" }));
    await denied("watch", () => tickets.toggleWatcherAction({ workspaceId: A(), key: "BBB-1" }));
    await denied("addLabel", () => tickets.addTicketLabelAction({ workspaceId: A(), key: "BBB-1", labelId: s.labelB.id }));
    await denied("removeLabel", () => tickets.removeTicketLabelAction({ workspaceId: A(), key: "BBB-1", labelId: s.labelB.id }));
    await denied("createTicket", () => tickets.createTicketAction({ workspaceId: A(), projectKey: "BBB", title: "Hacked" }));
  });

  it("rejects foreign paired ids and hides foreign search results", async () => {
    await denied("createTicketOptions", () => tickets.createTicketOptionsAction({ workspaceId: A(), projectKey: "BBB" }));
    await denied("createTicketLink", () =>
      tickets.createTicketLinkAction({ workspaceId: A(), key: "AAA-1", targetKey: "BBB-1", relation: "relates to" }),
    );
    await denied("removeTicketLink", () =>
      tickets.removeTicketLinkAction({ workspaceId: A(), key: "AAA-1", targetId: s.linkB.targetTicketId, relation: "relates to" }),
    );
    const searched = await tickets.searchLinkableTicketsAction({ workspaceId: A(), query: "Foreign ticket" });
    if (searched.ok) {
      expect(JSON.stringify(searched.data)).not.toContain(s.ticketB.id);
      expect(JSON.stringify(searched.data)).not.toContain("BBB-1");
    }
  });
});

describe("K8: foreign nested ids are rejected under the caller's own workspace", () => {
  it("rejects foreign assignees, sprints, labels, leads and base versions", async () => {
    await denied("updateTicket(assigneeId)", () => tickets.updateTicketAction({ workspaceId: A(), key: "AAA-1", assigneeId: s.userB.id }));
    await denied("createTicket(sprintId)", () =>
      tickets.createTicketAction({ workspaceId: A(), projectKey: "AAA", title: "Hacked", sprintId: s.sprintB.id }),
    );
    await denied("addTicketLabel(labelId)", () => tickets.addTicketLabelAction({ workspaceId: A(), key: "AAA-1", labelId: s.labelB.id }));
    await denied("createProject(leadId)", () =>
      projects.createProjectAction({ workspaceId: A(), key: "BBB", name: "Hacked", leadId: s.userB.id }),
    );
    await denied("updateProject(leadId)", () => projects.updateProjectSettingsAction({ workspaceId: A(), key: "AAA", leadId: s.userB.id }));
    await denied("saveDraft(baseVersionId)", () =>
      wiki.saveDraftAction({
        workspaceId: A(),
        spaceKey: "DOCS",
        pageId: s.pageA.id,
        title: "Hacked",
        contentJson: { type: "doc", content: [{ type: "paragraph" }] },
        baseVersionId: s.versionB.id,
      }),
    );
  });
});

describe("K8: comment actions reject foreign ids", () => {
  it("rejects comments on a foreign ticket and foreign comment ids", async () => {
    await denied("createComment", () => comments.createCommentAction({ workspaceId: A(), key: "BBB-1", body: "Hacked", bodyJson: {} }));
    await denied("updateComment", () =>
      comments.updateCommentAction({ workspaceId: A(), key: "BBB-1", commentId: s.commentB.id, body: "Hacked", bodyJson: {} }),
    );
    await denied("resolveComment", () =>
      comments.resolveCommentAction({ workspaceId: A(), key: "BBB-1", commentId: s.commentB.id, resolved: true }),
    );
    await denied("pinComment", () => comments.pinCommentAction({ workspaceId: A(), key: "BBB-1", commentId: s.commentB.id, pinned: true }));
    await denied("listClosedComments", () => comments.listClosedCommentsPageAction({ workspaceId: A(), key: "BBB-1" }));
    await denied("deleteComment", () => comments.deleteCommentAction({ workspaceId: A(), key: "BBB-1", commentId: s.commentB.id }));
    await denied("toggleReaction", () =>
      comments.toggleReactionAction({ workspaceId: A(), key: "BBB-1", commentId: s.commentB.id, emoji: "thumbsup" }),
    );
  });
});

describe("K8: attachment actions reject foreign ids", () => {
  it("rejects upload, confirm, delete, cancel, list and link on B resources", async () => {
    await denied("requestUpload(ticket)", () =>
      attachments.requestUploadAction({ filename: "hack.txt", sizeBytes: 4, mimeType: "text/plain", ticketId: s.ticketB.id }),
    );
    await denied("requestUpload(page)", () =>
      attachments.requestUploadAction({ filename: "hack.txt", sizeBytes: 4, mimeType: "text/plain", pageId: BPAGE() }),
    );
    await denied("confirmUpload", () => attachments.confirmUploadAction({ attachmentId: s.attachmentB.id }));
    await denied("deleteAttachment", () => attachments.deleteAttachmentAction({ attachmentId: s.attachmentB.id }));
    await denied("cancelUpload", () => attachments.cancelUploadAction({ attachmentId: s.attachmentB.id }));
    await denied("listPageAttachments", () => attachments.listPageAttachmentsAction({ pageId: BPAGE() }));
    await denied("linkCommentAttachments", () =>
      attachments.linkCommentAttachmentsAction({ commentId: s.commentB.id, attachmentIds: [s.attachmentB.id] }),
    );
  });
});

describe("K8: project, label and sprint actions reject foreign ids", () => {
  it("rejects foreign workspaces, projects, labels and sprints", async () => {
    await denied("createProject", () => projects.createProjectAction({ workspaceId: B(), key: "HACK", name: "Hacked" }));
    await denied("updateProject", () => projects.updateProjectSettingsAction({ workspaceId: A(), key: "BBB", name: "Hacked" }));
    await denied("archiveProject", () => projects.archiveProjectAction({ workspaceId: A(), key: "BBB" }));
    await denied("createLabel", () => projects.createLabelAction({ workspaceId: A(), projectKey: "BBB", name: "x", color: "#000000" }));
    await denied("renameLabel", () => projects.renameLabelAction({ workspaceId: A(), projectKey: "BBB", labelId: s.labelB.id, name: "x" }));
    await denied("deleteLabel", () => projects.deleteLabelAction({ workspaceId: A(), projectKey: "BBB", labelId: s.labelB.id }));
    await denied("toggleStar", () => projects.toggleStarAction({ workspaceId: A(), targetType: "project", targetId: s.projectB.id }));
    await denied("createSprint", () => sprints.createSprintAction({ workspaceId: A(), projectKey: "BBB", name: "x" }));
    await denied("updateSprint", () =>
      sprints.updateSprintAction({ workspaceId: A(), projectKey: "BBB", sprintId: s.sprintB.id, name: "x" }),
    );
    await denied("deleteSprint", () => sprints.deleteSprintAction({ workspaceId: A(), projectKey: "BBB", sprintId: s.sprintB.id }));
    await denied("startSprint", () => sprints.startSprintAction({ workspaceId: A(), projectKey: "BBB", sprintId: s.sprintB.id }));
    await denied("completeSprint", () =>
      sprints.completeSprintAction({ workspaceId: A(), projectKey: "BBB", sprintId: s.sprintB.id, destination: "backlog" }),
    );
  });
});

describe("K8: wiki actions reject foreign ids", () => {
  it("rejects foreign spaces", async () => {
    await denied("listSpaces", () => wiki.listSpacesAction({ workspaceId: B() }));
    await denied("createSpace", () => wiki.createSpaceAction({ workspaceId: B(), key: "HACK", name: "Hacked" }));
    await denied("updateSpace", () => wiki.updateSpaceAction({ workspaceId: A(), spaceKey: BKEY, name: "Hacked" }));
    await denied("setSpaceMember", () =>
      wiki.setSpaceMemberAction({ workspaceId: A(), spaceKey: BKEY, userId: s.userB.id, access: "view" }),
    );
    await denied("removeSpaceMember", () => wiki.removeSpaceMemberAction({ workspaceId: A(), spaceKey: BKEY, userId: s.userB.id }));
    await denied("archiveSpace", () => wiki.archiveSpaceAction({ workspaceId: A(), spaceKey: BKEY }));
  });

  it("rejects foreign pages, drafts, versions, templates and page comments", async () => {
    const scope = { workspaceId: A(), spaceKey: BKEY, pageId: BPAGE() };
    await denied("listTree", () => wiki.listTreeAction({ workspaceId: A(), spaceKey: BKEY }));
    await denied("treeChildren", () => wiki.treeChildrenAction({ ...scope, parentId: BPAGE() }));
    await denied("treeBranch", () => wiki.treeBranchAction(scope));
    await denied("moveTargets", () => wiki.moveTargetsAction(scope));
    await denied("pageLinkSearch", () => wiki.pageLinkSearchAction({ workspaceId: B(), query: "x" }));
    await denied("pageLinkResolve", () => wiki.pageLinkResolveAction({ workspaceId: B(), ids: [BPAGE()] }));
    await denied("linkTicketToPage", () => wiki.linkTicketToPageAction({ ...scope, ticketKey: "AAA-1" }));
    await denied("createPage", () => wiki.createPageAction({ workspaceId: A(), spaceKey: BKEY, title: "Hacked" }));
    await denied("renamePage", () => wiki.renamePageAction({ ...scope, title: "Hacked" }));
    await denied("movePage", () => wiki.movePageAction({ ...scope, parentId: null, beforeId: null }));
    await denied("archivePage", () => wiki.archivePageAction(scope));
    await denied("restorePage", () => wiki.restorePageAction(scope));
    await denied("getDraft", () => wiki.getDraftAction(scope));
    await denied("saveDraft", () =>
      wiki.saveDraftAction({ ...scope, title: "x", contentJson: { type: "doc", content: [{ type: "paragraph" }] }, baseVersionId: null }),
    );
    await denied("discardDraft", () => wiki.discardDraftAction(scope));
    await denied("publish", () =>
      wiki.publishAction({
        ...scope,
        title: "x",
        contentJson: { type: "doc", content: [{ type: "paragraph" }] },
        message: null,
        baseVersionId: null,
      }),
    );
    await denied("listVersions", () => wiki.listVersionsAction(scope));
    await denied("getVersion", () => wiki.getVersionAction({ ...scope, versionNumber: 1 }));
    await denied("restoreVersion", () => wiki.restoreVersionAction({ ...scope, versionNumber: 1 }));
    await denied("ticketBacklinks", () => wiki.ticketBacklinksAction({ workspaceId: A(), ticketId: s.ticketB.id }));
    await denied("listTemplates", () => wiki.listTemplatesAction({ workspaceId: B() }));
    await denied("createTemplate", () => wiki.createTemplateAction({ workspaceId: B(), name: "Hacked" }));
    await denied("listPageComments", () => wiki.listPageCommentsAction(scope));
    await denied("listClosedPageComments", () => wiki.listClosedPageCommentsAction(scope));
    await denied("addPageComment", () =>
      wiki.addPageCommentAction({ ...scope, bodyText: "Hacked", bodyJson: {}, parentCommentId: null, attachmentIds: [] }),
    );
    await denied("updatePageComment", () =>
      wiki.updatePageCommentAction({ ...scope, commentId: s.pageCommentB.id, bodyText: "Hacked", bodyJson: {} }),
    );
    await denied("deletePageComment", () => wiki.deletePageCommentAction({ ...scope, commentId: s.pageCommentB.id }));
    await denied("resolvePageComment", () => wiki.resolvePageCommentAction({ ...scope, commentId: s.pageCommentB.id, resolved: true }));
    await denied("pinPageComment", () => wiki.pinPageCommentAction({ ...scope, commentId: s.pageCommentB.id, pinned: true }));
  });
});

describe("K8: notification, invite and workspace actions reject foreign ids", () => {
  it("rejects foreign workspace slugs, ids and notifications", async () => {
    await denied("notificationBell", () => notifications.notificationBellAction({ ws: BSLUG() }));
    await denied("markNotificationRead", () => notifications.markNotificationReadAction({ workspaceId: B(), id: s.notificationB.id }));
    await denied("markAllRead", () => notifications.markAllNotificationsReadAction({ workspaceId: B() }));
    await denied("paletteSearch", () => palette.paletteSearchAction({ ws: BSLUG(), q: "secret" }));
    await denied("inviteMembers", () => invites.inviteMembersAction({ slug: BSLUG(), emails: ["new@example.test"], role: "member" }));
    await denied("resendInvite", () => invites.resendInviteAction({ id: s.inviteB.id }));
    await denied("revokeInvite", () => invites.revokeInviteAction({ id: s.inviteB.id }));
    await denied("updateWorkspaceSettings", () => workspaces.updateWorkspaceSettingsAction({ slug: BSLUG(), name: "Hacked" }));
    await denied("changeMemberRole", () => workspaces.changeMemberRoleAction({ slug: BSLUG(), userId: s.userB.id, role: "member" }));
    await denied("removeMember", () => workspaces.removeMemberAction({ slug: BSLUG(), userId: s.userB.id }));
  });
});

describe("K8: rejected actions leave foreign data untouched", () => {
  it("does not rename, archive or delete any row from workspace B", async () => {
    const before = await Promise.all([
      db.select({ title: ticketTable.title }).from(ticketTable).where(eq(ticketTable.id, s.ticketB.id)).limit(1),
      db.select({ name: workspaceTable.name }).from(workspaceTable).where(eq(workspaceTable.id, B())).limit(1),
      db.select({ title: pageTable.title }).from(pageTable).where(eq(pageTable.id, BPAGE())).limit(1),
      db.select({ name: labelTable.name }).from(labelTable).where(eq(labelTable.id, s.labelB.id)).limit(1),
      db.select({ name: sprintTable.name }).from(sprintTable).where(eq(sprintTable.id, s.sprintB.id)).limit(1),
      db.select({ name: spaceTable.name }).from(spaceTable).where(eq(spaceTable.id, s.spaceB.id)).limit(1),
    ]);

    await tickets.updateTicketAction({ workspaceId: A(), key: "BBB-1", title: "Hacked" });
    await tickets.archiveTicketAction({ workspaceId: A(), key: "BBB-1" });
    await workspaces.updateWorkspaceSettingsAction({ slug: BSLUG(), name: "Hacked" });
    await wiki.renamePageAction({ workspaceId: A(), spaceKey: BKEY, pageId: BPAGE(), title: "Hacked" });
    await wiki.archivePageAction({ workspaceId: A(), spaceKey: BKEY, pageId: BPAGE() });
    await projects.renameLabelAction({ workspaceId: A(), projectKey: "BBB", labelId: s.labelB.id, name: "hacked" });
    await projects.deleteLabelAction({ workspaceId: A(), projectKey: "BBB", labelId: s.labelB.id });
    await sprints.updateSprintAction({ workspaceId: A(), projectKey: "BBB", sprintId: s.sprintB.id, name: "Hacked" });
    await sprints.deleteSprintAction({ workspaceId: A(), projectKey: "BBB", sprintId: s.sprintB.id });
    await wiki.archiveSpaceAction({ workspaceId: A(), spaceKey: BKEY });
    await attachments.deleteAttachmentAction({ attachmentId: s.attachmentB.id });

    const after = await Promise.all([
      db.select({ title: ticketTable.title }).from(ticketTable).where(eq(ticketTable.id, s.ticketB.id)).limit(1),
      db.select({ name: workspaceTable.name }).from(workspaceTable).where(eq(workspaceTable.id, B())).limit(1),
      db.select({ title: pageTable.title }).from(pageTable).where(eq(pageTable.id, BPAGE())).limit(1),
      db.select({ name: labelTable.name }).from(labelTable).where(eq(labelTable.id, s.labelB.id)).limit(1),
      db.select({ name: sprintTable.name }).from(sprintTable).where(eq(sprintTable.id, s.sprintB.id)).limit(1),
      db.select({ name: spaceTable.name }).from(spaceTable).where(eq(spaceTable.id, s.spaceB.id)).limit(1),
    ]);
    expect(after).toEqual(before);
  });
});

describe("K8: admin actions reject a non-admin caller", () => {
  it("returns forbidden for every admin action", async () => {
    const probes: Probe[] = [
      ["setUserActive", () => admin.adminSetUserActiveAction({ userId: s.userB.id, active: false })],
      ["revokeSessions", () => admin.adminRevokeSessionsAction({ userId: s.userB.id })],
      ["resetTotp", () => admin.adminResetTotpAction({ userId: s.userB.id })],
      ["archiveWorkspace", () => admin.adminSetWorkspaceArchivedAction({ slug: BSLUG(), archived: true })],
      ["setQuota", () => admin.adminSetWorkspaceQuotaAction({ slug: BSLUG(), quotaBytes: 1 })],
      ["createAnnouncement", () => admin.adminCreateAnnouncementAction({ message: "Hacked", kind: "info" })],
      ["toggleAnnouncement", () => admin.adminSetAnnouncementActiveAction({ id: s.announcement.id, active: false })],
    ];
    for (const [label, call] of probes) {
      const result = await call();
      expect(result.ok, `${label} unexpectedly succeeded`).toBe(false);
      if (!result.ok) expect(result.error.code, `${label}`).toBe("forbidden");
    }
  });
});
