import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { integrationEndpoints } from "@/db/schema/api";
import { users } from "@/db/schema/identity";
import { meetingActionItems, meetings } from "@/db/schema/meetings";
import { notifications } from "@/db/schema/notifications";
import { pagePermissions, pages } from "@/db/schema/wiki";
import { invites, memberships } from "@/db/schema/workspaces";
import { createSession, loadSessionByToken } from "@/lib/auth/session";
import { NotFoundError, ValidationError } from "@/lib/errors";
import {
  createIntegrationEndpoint,
  enabledEndpointsForProvider,
  rotateIntegrationEndpointSecret,
  setIntegrationEndpointEnabled,
} from "@/lib/integrations/endpoints";
import { getMeeting } from "@/lib/meetings/read";
import { listForWorkspace, unreadCount } from "@/lib/notifications/service";
import type { Ctx } from "@/lib/permissions/can";
import { recentProjectDocs, setSpaceProject } from "@/lib/projects/docs";
import { createPage, linkTicketToPage } from "@/lib/wiki/pages";
import { buildPagePaths } from "@/lib/wiki/paths";
import { createSpace, getSpace } from "@/lib/wiki/spaces";
import { resendInvite } from "@/lib/workspaces/invites";
import { resetTestDb, testDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createInvite, createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "SEC" });
  await restrictProject(project.id);
  const ticket = await createTicket({ projectId: project.id, reporterId: owner.id, title: "Hidden title", number: 1 });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set([project.id]),
    systemRole: "user",
  });
  return { owner, member, workspace, project, ticket, ownerCtx: ctxFor(owner.id, "owner"), memberCtx: ctxFor(member.id, "member") };
}

/** A space with one public parent, one restricted child and a public grandchild. */
async function wiki(s: Awaited<ReturnType<typeof setup>>) {
  const space = await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
  const make = (title: string, parentId: string | null) => createPage(s.ownerCtx, s.workspace.id, "DOCS", { title, parentId });
  const root = await make("Root", null);
  const secret = await make("Secret plan", root.id);
  const leaf = await make("Leaf", secret.id);
  await testDb.update(pages).set({ inheritSpaceAccess: false }).where(eq(pages.id, secret.id));
  return { space, root, secret, leaf };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("N1: meeting action items", () => {
  it("hides a restricted ticket from members but not from owners", async () => {
    const s = await setup();
    const { root } = await wiki(s);
    const [meeting] = await testDb
      .insert(meetings)
      .values({ workspaceId: s.workspace.id, title: "Sync", meetingDate: "2026-12-25", createdBy: s.owner.id, agendaPageId: root.id })
      .returning();
    if (!meeting) throw new Error("no meeting");
    await testDb.insert(meetingActionItems).values({ meetingId: meeting.id, label: "Follow up", ticketId: s.ticket.id, rank: "a0" });
    const hidden = await getMeeting(s.memberCtx, s.workspace.id, meeting.id);
    expect(hidden.actionItems[0]).toMatchObject({ ticket: null, ticketHidden: true });
    expect(JSON.stringify(hidden)).not.toContain("Hidden title");
    const full = await getMeeting(s.ownerCtx, s.workspace.id, meeting.id);
    expect(full.actionItems[0]?.ticket?.title).toBe("Hidden title");
  });
});

describe("N2-N5: wiki titles", () => {
  it("answers a restricted ticket key like a missing one", async () => {
    const s = await setup();
    const { root } = await wiki(s);
    const link = (key: string) => linkTicketToPage(s.memberCtx, s.workspace.id, "DOCS", root.id, key);
    await expect(link("SEC-1")).rejects.toThrow(new NotFoundError("Ticket not found").message);
    await expect(link("SEC-99")).rejects.toThrow(new NotFoundError("Ticket not found").message);
  });

  it("applies page restrictions to project docs and breadcrumbs", async () => {
    const s = await setup();
    const open = await createProject({ workspaceId: s.workspace.id, key: "OPEN" });
    const { space, secret, leaf } = await wiki(s);
    await setSpaceProject(s.ownerCtx, s.workspace.id, "OPEN", space.id, true);
    const docs = await recentProjectDocs(s.memberCtx, s.workspace.id, open.id);
    expect(docs.map((doc) => doc.title).sort()).toEqual(["Leaf", "Root"]);
    const paths = await buildPagePaths(s.memberCtx, s.workspace.id, [{ id: leaf.id, title: "Leaf", parentId: secret.id }]);
    expect(paths.get(leaf.id)).toBe("Root / …");
  });

  it("gives members and archived titles to space admins only", async () => {
    const s = await setup();
    const { root } = await wiki(s);
    await testDb.update(pages).set({ archivedAt: new Date() }).where(eq(pages.id, root.id));
    expect(await getSpace(s.memberCtx, s.workspace.id, "DOCS")).toMatchObject({ members: [], archivedPages: [] });
    expect((await getSpace(s.ownerCtx, s.workspace.id, "DOCS")).archivedPages).toHaveLength(1);
  });
});

describe("S7: notification titles", () => {
  it("drops a page notification once the page is restricted", async () => {
    const s = await setup();
    const { secret } = await wiki(s);
    await testDb.insert(notifications).values({ userId: s.member.id, workspaceId: s.workspace.id, type: "mentioned", pageId: secret.id });
    expect(await listForWorkspace(s.memberCtx, s.workspace.id)).toHaveLength(0);
    expect(await unreadCount(s.memberCtx, s.workspace.id)).toBe(0);
    await testDb.insert(pagePermissions).values({ pageId: secret.id, userId: s.member.id, access: "view" });
    expect(await listForWorkspace(s.memberCtx, s.workspace.id)).toHaveLength(1);
    expect(await unreadCount(s.memberCtx, s.workspace.id)).toBe(1);
  });
});

describe("N6: inbound endpoints follow their creator", () => {
  it("goes dead when the creator leaves, and stays dead after a re-invite", async () => {
    const s = await setup();
    const second = await createUser();
    await createMembership({ workspaceId: s.workspace.id, userId: second.id, role: "owner" });
    const endpoint = await createIntegrationEndpoint(s.ownerCtx, s.workspace.id, { provider: "github", name: "Repo" });
    expect(await enabledEndpointsForProvider("github")).toHaveLength(1);

    await testDb.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, s.owner.id));
    expect(await enabledEndpointsForProvider("github")).toHaveLength(0);
    await testDb.update(users).set({ deactivatedAt: null }).where(eq(users.id, s.owner.id));

    await testDb.delete(memberships).where(eq(memberships.userId, s.owner.id));
    await createMembership({ workspaceId: s.workspace.id, userId: s.owner.id, role: "member" });
    const [row] = await testDb.select().from(integrationEndpoints).where(eq(integrationEndpoints.id, endpoint.id));
    expect(row?.enabled).toBe(false);

    await testDb.delete(memberships).where(eq(memberships.userId, s.owner.id));
    const secondCtx: Ctx = { ...s.ownerCtx, userId: second.id };
    await expect(setIntegrationEndpointEnabled(secondCtx, s.workspace.id, endpoint.id, true)).rejects.toThrow(ValidationError);
    await rotateIntegrationEndpointSecret(secondCtx, s.workspace.id, endpoint.id);
    await setIntegrationEndpointEnabled(secondCtx, s.workspace.id, endpoint.id, true);
    expect(await enabledEndpointsForProvider("github")).toHaveLength(1);
  });
});

describe("F2 and F5", () => {
  it("treats a deactivated account's session as signed out", async () => {
    const user = await createUser();
    const { token } = await createSession(user.id);
    expect(await loadSessionByToken(token)).not.toBeNull();
    await testDb.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, user.id));
    expect(await loadSessionByToken(token)).toBeNull();
  });

  it("never revives a revoked or expired invite", async () => {
    const s = await setup();
    for (const patch of [{ revokedAt: new Date() }, { expiresAt: new Date(0) }]) {
      const invite = await createInvite({ workspaceId: s.workspace.id, invitedBy: s.owner.id });
      await testDb.update(invites).set(patch).where(eq(invites.id, invite.id));
      await expect(resendInvite(s.ownerCtx, invite.id)).rejects.toThrow(ValidationError);
    }
  });
});
