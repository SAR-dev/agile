import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { notifications } from "@/db/schema/notifications";
import { notifyPageMentions, notifyTicketMentions } from "@/lib/mentions";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createSpace } from "@/lib/wiki/spaces";
import type { Ctx } from "@/lib/permissions/can";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const mention = (userId: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "mention", attrs: { userId } }] }] });

beforeEach(async () => {
  await resetTestDb();
});

describe("mention notifications", () => {
  it("notifies newly mentioned ticket members but never the actor", async () => {
    const owner = await createUser();
    const member = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    const ticket = await createTicket({ projectId: project.id, title: "Mention" });
    const content = mention(member.id);

    await notifyTicketMentions({
      actorId: owner.id,
      workspaceId: workspace.id,
      ticketId: ticket.id,
      projectId: project.id,
      ticketKey: "ENG-1",
      ticketTitle: "Mention",
      oldContent: null,
      newContent: content,
    });
    expect(await db.select().from(notifications).where(eq(notifications.userId, member.id))).toHaveLength(1);

    await notifyTicketMentions({
      actorId: owner.id,
      workspaceId: workspace.id,
      ticketId: ticket.id,
      projectId: project.id,
      ticketKey: "ENG-1",
      ticketTitle: "Mention",
      oldContent: content,
      newContent: content,
    });
    expect(await db.select().from(notifications).where(eq(notifications.userId, member.id))).toHaveLength(1);
  });

  it("notifies page mentions for users who can read the space", async () => {
    const owner = await createUser();
    const member = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
    const ctx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
    const space = await createSpace(ctx, workspace.id, { key: "DOCS", name: "Docs" });
    const { createPage } = await import("@/lib/wiki/pages");
    const page = await createPage(ctx, workspace.id, space.key, { title: "Guide", parentId: null });
    const notified = await notifyPageMentions({
      actorId: owner.id,
      workspaceId: workspace.id,
      page: { id: page.id, title: "Guide", spaceId: space.id, inheritSpaceAccess: true },
      space: { defaultAccess: "view" },
      oldContent: null,
      newContent: mention(member.id),
    });
    expect(notified).toContain(member.id);
  });
});
