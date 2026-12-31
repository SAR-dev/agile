import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { projectMembers } from "@/db/schema/projects";
import { pageComments, spaces } from "@/db/schema/wiki";
import { searchPlanSources } from "@/lib/day-plan/search";
import type { Ctx } from "@/lib/permissions/can";
import { createPage } from "@/lib/wiki/pages";
import { createSpace } from "@/lib/wiki/spaces";
import { createComment } from "../factories/comments";
import { resetTestDb, testDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  await createSpace(ownerCtx(owner, workspace), workspace.id, { key: "DOCS", name: "Docs" });
  const ctx = (user: typeof owner, role: "owner" | "member", restricted = new Set<string>()): Ctx => ({
    userId: user.id,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: restricted,
  });
  return { owner, member, workspace, project, ownerCtx: ctx(owner, "owner"), memberCtx: ctx(member, "member"), ctx };
}

function ownerCtx(user: { id: string }, workspace: { id: string }): Ctx {
  return { userId: user.id, memberships: new Map([[workspace.id, "owner"]]), projectRoles: new Map(), restrictedProjects: new Set() };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("searchPlanSources", () => {
  it("returns nothing for a blank query", async () => {
    const s = await setup();
    expect(await searchPlanSources(s.ownerCtx, s.workspace.id, s.workspace.slug, "   ")).toEqual([]);
  });

  it("finds tickets, pages, ticket comments and page comments the caller can read", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id, title: "Fix login redirect" });
    const page = await createPage(s.ownerCtx, s.workspace.id, "DOCS", { title: "Onboarding Handbook" });
    const ticketComment = await createComment({ ticketId: ticket.id, authorId: s.owner.id, body: "Check the redirect cookie" });
    await testDb.insert(pageComments).values({
      pageId: page.id,
      authorId: s.owner.id,
      bodyJson: {},
      bodyText: "Add a redirect note",
    });

    const hits = await searchPlanSources(s.ownerCtx, s.workspace.id, s.workspace.slug, "redirect");
    expect(hits.map((hit) => hit.sourceType).sort()).toEqual(["comment", "page_comment", "ticket"]);
    const ticketHit = hits.find((hit) => hit.sourceType === "ticket");
    expect(ticketHit?.target).toContain("Fix login redirect");
    expect(ticketHit?.href).toBe(`/w/${s.workspace.slug}/tickets/ENG-${ticket.number}`);
    expect(hits.find((hit) => hit.sourceType === "comment")?.id).toBe(ticketComment.id);
    expect(hits.find((hit) => hit.sourceType === "page_comment")?.target).toContain("Add a redirect note");
  });

  it("drops hits from restricted projects and private pages for members without access", async () => {
    const s = await setup();
    await restrictProject(s.project.id);
    await testDb.insert(projectMembers).values({ projectId: s.project.id, userId: s.owner.id, role: "lead" });
    const ticket = await createTicket({ projectId: s.project.id, title: "Secret launch plan" });
    await createComment({ ticketId: ticket.id, authorId: s.owner.id, body: "Secret launch comment" });
    await createSpace(s.ownerCtx, s.workspace.id, { key: "SECRET", name: "Secret" });
    await testDb.update(spaces).set({ defaultAccess: "none" }).where(eq(spaces.key, "SECRET"));
    const page = await createPage(s.ownerCtx, s.workspace.id, "SECRET", { title: "Secret handbook" });
    await testDb.insert(pageComments).values({ pageId: page.id, authorId: s.owner.id, bodyJson: {}, bodyText: "Secret handbook note" });

    expect((await searchPlanSources(s.ownerCtx, s.workspace.id, s.workspace.slug, "Secret")).length).toBeGreaterThan(0);
    const blind = s.ctx(s.member, "member", new Set([s.project.id]));
    expect(await searchPlanSources(blind, s.workspace.id, s.workspace.slug, "Secret")).toEqual([]);
  });
});
