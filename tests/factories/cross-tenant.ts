import { randomUUID } from "node:crypto";
import { db } from "@/db/index";
import { announcements } from "@/db/schema/announcements";
import { attachments } from "@/db/schema/attachments";
import { notifications } from "@/db/schema/notifications";
import { labels } from "@/db/schema/projects";
import { sprints } from "@/db/schema/sprints";
import { ticketLinks } from "@/db/schema/tickets";
import { pageComments, pageDrafts, pages, pageTemplates, pageVersions, spaceMembers, spaces } from "@/db/schema/wiki";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { createComment } from "./comments";
import { createTicket } from "./tickets";
import { createInvite, createProject, createUser, createWorkspace } from "./workspaces";

/**
 * Two isolated workspaces plus one foreign-owned resource of each kind.
 * The caller is a member of workspace A and must not be able to touch any id
 * or slug belonging to workspace B through a server action.
 */
export async function setupCrossTenant() {
  const userA = await createUser({ name: "Tenant A" });
  const userB = await createUser({ name: "Tenant B" });
  const workspaceA = await createWorkspace({ ownerId: userA.id, name: "Workspace A", slug: "tenant-a" });
  const workspaceB = await createWorkspace({ ownerId: userB.id, name: "Workspace B", slug: "tenant-b" });

  const projectA = await createProject({ workspaceId: workspaceA.id, key: "AAA" });
  const projectB = await createProject({ workspaceId: workspaceB.id, key: "BBB" });
  const ticketA = await createTicket({ projectId: projectA.id, reporterId: userA.id, title: "Ticket A", number: 1 });
  const ticketB = await createTicket({ projectId: projectB.id, reporterId: userB.id, title: "Ticket B", number: 1 });
  const ticketB2 = await createTicket({ projectId: projectB.id, reporterId: userB.id, title: "Ticket B2", number: 2 });
  const [firstId, secondId] = [ticketB.id, ticketB2.id].sort();
  const [linkB] = await db
    .insert(ticketLinks)
    .values({ sourceTicketId: firstId, targetTicketId: secondId, type: "relates", createdBy: userB.id })
    .returning();
  const commentB = await createComment({ ticketId: ticketB.id, authorId: userB.id, body: "Foreign comment" });
  const inviteB = await createInvite({ workspaceId: workspaceB.id, invitedBy: userB.id });

  const [labelB] = await db.insert(labels).values({ projectId: projectB.id, name: "foreign-label", color: "#123456" }).returning();
  const [sprintB] = await db.insert(sprints).values({ projectId: projectB.id, name: "Foreign sprint", state: "planned" }).returning();
  const [attachmentB] = await db
    .insert(attachments)
    .values({
      workspaceId: workspaceB.id,
      uploaderId: userB.id,
      ticketId: ticketB.id,
      filename: "foreign.txt",
      mimeType: "text/plain",
      sizeBytes: 10,
      storageKey: `foreign/${randomUUID()}`,
      status: "ready",
    })
    .returning();

  const [spaceA] = await db
    .insert(spaces)
    .values({ workspaceId: workspaceA.id, key: "DOCS", name: "Space A", createdBy: userA.id })
    .returning();
  const [pageA] = await db.insert(pages).values({ spaceId: spaceA.id, title: "Page A", createdBy: userA.id, rank: "a0" }).returning();
  const [versionA] = await db
    .insert(pageVersions)
    .values({ pageId: pageA.id, versionNumber: 1, title: "Page A", contentJson: {}, authorId: userA.id })
    .returning();
  const [spaceB] = await db
    .insert(spaces)
    .values({ workspaceId: workspaceB.id, key: "FOREIGN", name: "Foreign space", createdBy: userB.id })
    .returning();
  await db.insert(spaceMembers).values({ spaceId: spaceB.id, userId: userB.id, access: "admin" });
  const [pageB] = await db.insert(pages).values({ spaceId: spaceB.id, title: "Foreign page", createdBy: userB.id, rank: "a0" }).returning();
  const [pageAttachmentB] = await db
    .insert(attachments)
    .values({
      workspaceId: workspaceB.id,
      uploaderId: userB.id,
      pageId: pageB.id,
      filename: "foreign-page.txt",
      mimeType: "text/plain",
      sizeBytes: 10,
      storageKey: `foreign-page/${randomUUID()}`,
      status: "ready",
    })
    .returning();
  const [versionB] = await db
    .insert(pageVersions)
    .values({ pageId: pageB.id, versionNumber: 1, title: "Foreign page", contentJson: {}, authorId: userB.id })
    .returning();
  const [pageCommentB] = await db
    .insert(pageComments)
    .values({ pageId: pageB.id, authorId: userB.id, bodyJson: {}, bodyText: "Foreign page comment" })
    .returning();
  await db.insert(pageDrafts).values({ pageId: pageB.id, userId: userB.id, baseVersionId: versionB.id });
  const [templateB] = await db
    .insert(pageTemplates)
    .values({ workspaceId: workspaceB.id, name: "Foreign template", createdBy: userB.id })
    .returning();
  const [announcement] = await db
    .insert(announcements)
    .values({ message: "Foreign announcement", kind: "info", createdBy: userB.id })
    .returning();
  const [notificationB] = await db
    .insert(notifications)
    .values({ userId: userB.id, workspaceId: workspaceB.id, type: "mentioned", emailPending: false })
    .returning();

  const { token } = await createSession(userA.id);
  const jar = new Map<string, string>([[SESSION_COOKIE, token]]);

  return {
    userA,
    userB,
    workspaceA,
    workspaceB,
    projectA,
    projectB,
    ticketA,
    ticketB,
    ticketB2,
    linkB,
    commentB,
    inviteB,
    labelB,
    sprintB,
    attachmentB,
    pageAttachmentB,
    spaceA,
    pageA,
    versionA,
    spaceB,
    pageB,
    versionB,
    pageCommentB,
    templateB,
    announcement,
    notificationB,
    jar,
  };
}

export type CrossTenant = Awaited<ReturnType<typeof setupCrossTenant>>;
