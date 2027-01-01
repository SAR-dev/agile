import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { paletteSearchAction } from "@/app/actions/search";
import { db } from "@/db/index";
import { projectMembers, projects, stars } from "@/db/schema/projects";
import { sprints } from "@/db/schema/sprints";
import { tickets } from "@/db/schema/tickets";
import { pages } from "@/db/schema/wiki";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { globalSearch } from "@/lib/search/service";
import { getActiveSprint } from "@/lib/sprints/queries";
import { publish } from "@/lib/wiki/drafts";
import { createPage } from "@/lib/wiki/pages";
import { archiveSpace, createSpace, setSpaceMember, updateSpace } from "@/lib/wiki/spaces";
import { defaultStatus, ensureDefaultStatuses } from "@/lib/workspaces/statuses";
import { defaultType, ensureDefaultTypes } from "@/lib/workspaces/ticket-types";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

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

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function setup() {
  const owner = await createUser({ name: "Ada Owner" });
  const member = await createUser({ name: "Mo Member" });
  const outsider = await createUser({ name: "Ot Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id, slug: "acme" });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG", name: "Engineering" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id, slug: "other" });
  const otherProject = await createProject({ workspaceId: otherWorkspace.id, key: "EXT", name: "External" });
  const ctx = (user: typeof owner, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId: user.id,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  return {
    owner,
    member,
    outsider,
    workspace,
    otherWorkspace,
    project,
    otherProject,
    ownerCtx: ctx(owner, "owner"),
    memberCtx: ctx(member, "member"),
    outsiderCtx: ctx(outsider, "owner", otherWorkspace.id),
    strangerCtx: { userId: outsider.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() } as Ctx,
  };
}

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("globalSearch: workspace scoping", () => {
  it("finds tickets by title, description and key but never crosses workspaces", async () => {
    const { ownerCtx, strangerCtx, project, otherProject, workspace } = await setup();
    const mine = await createTicket({ projectId: project.id, title: "Deployment checklist" });
    await db.update(tickets).set({ descriptionText: "Roll out the caching layer" }).where(eq(tickets.id, mine.id));
    await createTicket({ projectId: otherProject.id, title: "Deployment elsewhere" });

    const hits = await globalSearch(ownerCtx, workspace.id, { q: "deploy" });
    expect(hits.tickets.map((hit) => hit.key)).toContain(`ENG-${mine.number}`);
    expect(hits.tickets.every((hit) => hit.projectKey === "ENG")).toBe(true);

    // Partial-word match through the description column (weight B).
    const byBody = await globalSearch(ownerCtx, workspace.id, { q: "caching" });
    expect(byBody.tickets.map((hit) => hit.id)).toEqual([mine.id]);
    expect(byBody.tickets[0]?.snippet).toContain("caching");

    // Exact rendered key (`ENG-1`) ranks and matches.
    const byKey = await globalSearch(ownerCtx, workspace.id, { q: `ENG-${mine.number}` });
    expect(byKey.tickets[0]?.id).toBe(mine.id);

    // No membership at all: NotFound, not a leak.
    await expect(globalSearch(strangerCtx, workspace.id, { q: "deploy" })).rejects.toThrow("Not found");
  });

  it("applies project, type and status filters", async () => {
    const { ownerCtx, project, workspace } = await setup();
    const bug = await createTicket({ projectId: project.id, title: "Login form breaks", type: "bug", status: "in_progress" });
    await createTicket({ projectId: project.id, title: "Login form polish", type: "task" });

    const bugs = await globalSearch(ownerCtx, workspace.id, { q: "login", filters: { type: "bug", status: "in_progress" } });
    expect(bugs.tickets.map((hit) => hit.id)).toEqual([bug.id]);

    const otherProject = await createProject({ workspaceId: workspace.id, key: "OPS" });
    const scoped = await globalSearch(ownerCtx, workspace.id, { filters: { project: "OPS" } });
    expect(scoped.tickets.every((hit) => hit.projectKey === "OPS")).toBe(true);
    expect(otherProject.key).toBe("OPS");
  });

  it("resolves status display names and loose forms tolerantly (A14a)", async () => {
    const { ownerCtx, owner, member, project, workspace } = await setup();
    const doing = await createTicket({ projectId: project.id, title: "Alpha needle", status: "in_progress", assigneeId: owner.id });
    await createTicket({ projectId: project.id, title: "Beta needle", assigneeId: member.id });
    await createTicket({ projectId: project.id, title: "Gamma needle" });

    const idsFor = async (q: string) => (await globalSearch(ownerCtx, workspace.id, { q })).tickets.map((hit) => hit.id);

    expect(await idsFor('status:"In Progress"')).toEqual([doing.id]);
    expect(await idsFor("status:in-progress")).toEqual([doing.id]);
    expect(await idsFor("status:INPROGRESS")).toEqual([doing.id]);
    expect(await idsFor("status:in_progress")).toEqual([doing.id]);
    expect(await idsFor("status:doing")).toEqual([doing.id]);
    // Unknown values match nothing rather than widening the search.
    expect(await idsFor("status:nope")).toEqual([]);
  });

  it("resolves assignee first/last names and unassigned tolerantly (A14a)", async () => {
    const { ownerCtx, owner, member, project, workspace } = await setup();
    const mine = await createTicket({ projectId: project.id, title: "Alpha needle", status: "in_progress", assigneeId: owner.id });
    const theirs = await createTicket({ projectId: project.id, title: "Beta needle", assigneeId: member.id });
    const free = await createTicket({ projectId: project.id, title: "Gamma needle" });

    const idsFor = async (q: string) => (await globalSearch(ownerCtx, workspace.id, { q })).tickets.map((hit) => hit.id);

    expect(await idsFor("assignee:Ada")).toEqual([mine.id]);
    expect(await idsFor("assignee:Owner")).toEqual([mine.id]);
    expect(await idsFor('assignee:"mo member"')).toEqual([theirs.id]);
    expect(await idsFor("assignee:unassigned")).toEqual([free.id]);
    expect(await idsFor("assignee:nobody@example.test")).toEqual([]);
  });

  it("reports full totals beyond the result window (A2a)", async () => {
    const { ownerCtx, project, workspace } = await setup();
    for (let i = 0; i < 3; i++) {
      await createTicket({ projectId: project.id, title: `Deploy window ${i}` });
    }
    const hits = await globalSearch(ownerCtx, workspace.id, { q: "deploy", ticketLimit: 2 });
    expect(hits.tickets).toHaveLength(2);
    expect(hits.ticketTotal).toBe(3);
    expect(hits.pageTotal).toBe(0);

    const bugs = await globalSearch(ownerCtx, workspace.id, { q: "deploy", filters: { type: "bug" } });
    expect(bugs.ticketTotal).toBe(0);
  });

  it("pages sorted search hits with a cursor (A2b)", async () => {
    const s = await setup();
    const { ownerCtx, project, workspace } = s;
    // Direct inserts carry explicit updated_at values (the set_updated_at
    // trigger would overwrite them on UPDATE).
    await ensureDefaultStatuses(workspace.id);
    await ensureDefaultTypes(workspace.id);
    const status = await defaultStatus(workspace.id);
    const type = await defaultType(workspace.id);
    const mk = async (number: number, title: string, updatedAt: string) => {
      const [row] = await db
        .insert(tickets)
        .values({
          projectId: project.id,
          number,
          typeId: type.id,
          title,
          statusId: status.id,
          priority: "medium",
          reporterId: s.owner.id,
          rank: `a${number}`,
          createdAt: new Date(updatedAt),
          updatedAt: new Date(updatedAt),
        })
        .returning();
      if (!row) throw new Error("fixture failed");
      return row;
    };
    const first = await mk(1, "Cursorneedle one", "2026-12-10T10:00:00Z");
    const second = await mk(2, "Cursorneedle two", "2026-12-09T10:00:00Z");
    const third = await mk(3, "Cursorneedle three", "2026-12-08T10:00:00Z");

    const page1 = await globalSearch(ownerCtx, workspace.id, { q: "cursorneedle", sort: "updated", ticketLimit: 2 });
    expect(page1.tickets.map((hit) => hit.id)).toEqual([first.id, second.id]);
    expect(page1.ticketTotal).toBe(3);
    expect(page1.nextTicketCursor).toBeTruthy();

    const page2 = await globalSearch(ownerCtx, workspace.id, {
      q: "cursorneedle",
      sort: "updated",
      ticketLimit: 2,
      cursor: page1.nextTicketCursor ?? undefined,
    });
    expect(page2.tickets.map((hit) => hit.id)).toEqual([third.id]);
    expect(page2.nextTicketCursor).toBeNull();

    // Relevance (default) reports no cursor.
    const relevance = await globalSearch(ownerCtx, workspace.id, { q: "cursorneedle" });
    expect(relevance.nextTicketCursor).toBeNull();
  });

  it("returns recent tickets and pages when the query is empty", async () => {
    const { ownerCtx, project, workspace } = await setup();
    await createTicket({ projectId: project.id, title: "Anything at all" });
    const hits = await globalSearch(ownerCtx, workspace.id, {});
    expect(hits.tickets).toHaveLength(1);
    expect(hits.pages).toHaveLength(0);
  });
});

describe("globalSearch: page visibility", () => {
  it("hides pages from spaces the caller cannot view, but owners see them all", async () => {
    const { ownerCtx, memberCtx, workspace } = await setup();
    const open = await createSpace(ownerCtx, workspace.id, { key: "OPEN", name: "Open" });
    const secret = await createSpace(ownerCtx, workspace.id, { key: "SEC", name: "Secret" });
    await updateSpace(ownerCtx, workspace.id, secret.key, { defaultAccess: "none" });

    const openPage = await createPage(ownerCtx, workspace.id, open.key, { title: "Roadmap notes", parentId: null });
    const secretPage = await createPage(ownerCtx, workspace.id, secret.key, { title: "Secret roadmap", parentId: null });
    await publish(ownerCtx, workspace.id, open.key, openPage.id, {
      title: "Roadmap notes",
      contentJson: doc("Quarterly planning for the roadmap"),
      baseVersionId: null,
    });
    await publish(ownerCtx, workspace.id, secret.key, secretPage.id, {
      title: "Secret roadmap",
      contentJson: doc("Confidential roadmap planning"),
      baseVersionId: null,
    });

    const asOwner = await globalSearch(ownerCtx, workspace.id, { q: "roadmap" });
    expect(asOwner.pages.map((hit) => hit.id).sort()).toEqual([openPage.id, secretPage.id].sort());

    // A plain member gets `none` on the secret space: only the open page.
    const asMember = await globalSearch(memberCtx, workspace.id, { q: "roadmap" });
    expect(asMember.pages.map((hit) => hit.id)).toEqual([openPage.id]);
    expect(asMember.pages[0]?.path).toBe("");
    expect(asMember.pages[0]?.snippet).toContain("roadmap");

    // Explicit membership restores access.
    await setSpaceMember(ownerCtx, workspace.id, secret.key, memberCtx.userId, "view");
    const granted = await globalSearch(memberCtx, workspace.id, { q: "confidential" });
    expect(granted.pages.map((hit) => hit.id)).toEqual([secretPage.id]);
  });

  it("never returns archived pages", async () => {
    const { ownerCtx, workspace } = await setup();
    const space = await createSpace(ownerCtx, workspace.id, { key: "ARH", name: "Archive test" });
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Retired guide", parentId: null });
    await publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Retired guide",
      contentJson: doc("retiredcontent"),
      baseVersionId: null,
    });
    expect((await globalSearch(ownerCtx, workspace.id, { q: "retiredcontent" })).pages).toHaveLength(1);

    await db.update(pages).set({ archivedAt: new Date() }).where(eq(pages.id, page.id));
    expect((await globalSearch(ownerCtx, workspace.id, { q: "retiredcontent" })).pages).toHaveLength(0);
  });

  it("never returns archived spaces or deleted pages", async () => {
    const { ownerCtx, workspace } = await setup();
    const space = await createSpace(ownerCtx, workspace.id, { key: "TMP", name: "Temp" });
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doomed page", parentId: null });
    await publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doomed page",
      contentJson: doc("This page will be archived"),
      baseVersionId: null,
    });
    expect((await globalSearch(ownerCtx, workspace.id, { q: "archived" })).pages).toHaveLength(1);

    await archiveSpace(ownerCtx, workspace.id, space.key);
    expect((await globalSearch(ownerCtx, workspace.id, { q: "archived" })).pages).toHaveLength(0);
    expect(page.id).toBeTruthy();
  });
});

describe("paletteSearchAction: five cases", () => {
  it("rejects an unauthenticated caller", async () => {
    await setup();
    const result = await paletteSearchAction({ ws: "acme", q: "anything" });
    expect(result).toMatchObject({ ok: false, error: { code: "unauthorized" } });
  });

  it("returns not found for a workspace the caller does not belong to", async () => {
    const { outsider } = await setup();
    await login(outsider);
    const result = await paletteSearchAction({ ws: "acme", q: "" });
    expect(result).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("validates the query length", async () => {
    const { owner } = await setup();
    await login(owner);
    const result = await paletteSearchAction({ ws: "acme", q: "x".repeat(201) });
    expect(result).toMatchObject({ ok: false, error: { code: "validation" } });
  });

  it("returns workspace-scoped hits plus the palette boot data", async () => {
    const { owner, project, workspace } = await setup();
    await login(owner);
    const ticket = await createTicket({ projectId: project.id, title: "Searchable ticket" });
    const space = await createSpace(
      {
        userId: owner.id,
        memberships: new Map([[workspace.id, "owner"] as const]),
        projectRoles: new Map(),
        restrictedProjects: new Set(),
      },
      workspace.id,
      {
        key: "DOC",
        name: "Docs",
      },
    );
    const page = await createPage(
      {
        userId: owner.id,
        memberships: new Map([[workspace.id, "owner"] as const]),
        projectRoles: new Map(),
        restrictedProjects: new Set(),
      },
      workspace.id,
      space.key,
      {
        title: "Searchable page",
        parentId: null,
      },
    );

    const result = await paletteSearchAction({ ws: "acme", q: "searchable" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.workspaceId).toBe(workspace.id);
    expect(result.data.tickets.map((hit) => hit.id)).toContain(ticket.id);
    expect(result.data.pages.map((hit) => hit.id)).toContain(page.id);
    expect(result.data.projects).toEqual([{ id: project.id, key: "ENG", name: "Engineering", iconKey: null }]);
    expect(result.data.firstProjectKey).toBe("ENG");
    expect(result.data.people.map((person) => person.name).sort()).toEqual(["Ada Owner", "Mo Member"]);
  });

  it("caps results so the palette never renders an unbounded list", async () => {
    const { ownerCtx, project, workspace } = await setup();
    for (let index = 0; index < 12; index += 1) {
      await createTicket({ projectId: project.id, title: `Bulk item ${index}` });
    }
    const hits = await globalSearch(ownerCtx, workspace.id, { q: "bulk", ticketLimit: 6, pageLimit: 6 });
    expect(hits.tickets).toHaveLength(6);
  });
});

describe("getActiveSprint: read-only board header", () => {
  it("returns null when the project has no active sprint", async () => {
    const { ownerCtx, project, workspace } = await setup();
    expect(await getActiveSprint(ownerCtx, workspace.id, project.key)).toBeNull();
    expect(await getActiveSprint(ownerCtx, workspace.id, "NOPE")).toBeNull();
  });

  it("ignores planned sprints and summarizes the active one", async () => {
    const { ownerCtx, owner, project, workspace } = await setup();
    const [planned, active] = await db
      .insert(sprints)
      .values([
        { projectId: project.id, name: "Planned", state: "planned" },
        { projectId: project.id, name: "Sprint 3", state: "active", goal: "Ship it", startDate: "2026-12-01", endDate: "2026-12-14" },
      ])
      .returning();
    await createTicket({ projectId: project.id, sprintId: active?.id ?? null, title: "Done already", status: "done", estimate: 3 });
    await createTicket({
      projectId: project.id,
      sprintId: active?.id ?? null,
      title: "Still open",
      estimate: 2,
      assigneeId: owner.id,
    });

    const sprint = await getActiveSprint(ownerCtx, workspace.id, project.key);
    expect(sprint).toMatchObject({
      name: "Sprint 3",
      goal: "Ship it",
      startDate: "2026-12-01",
      endDate: "2026-12-14",
      incompleteCount: 1,
      totalPoints: 5,
      completedPoints: 3,
    });
    expect(planned?.state).toBe("planned");
  });

  it("refuses callers outside the workspace", async () => {
    const { strangerCtx, project, workspace } = await setup();
    await expect(getActiveSprint(strangerCtx, workspace.id, project.key)).rejects.toThrow("Not found");
  });
});

describe("starredNavAction", () => {
  it("lists the caller's starred projects and spaces for this workspace only", async () => {
    const { owner, outsider, ownerCtx, project, workspace } = await setup();
    const space = await createSpace(ownerCtx, workspace.id, { key: "ENG", name: "Engineering space" });
    await db.insert(stars).values([
      { userId: owner.id, targetType: "project", targetId: project.id },
      { userId: owner.id, targetType: "space", targetId: space.id },
    ]);

    const { starredNavAction } = await import("@/app/actions/project-nav");
    await login(owner);
    const result = await starredNavAction({ ws: workspace.slug });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.items).toEqual([
      {
        id: `project:${project.id}`,
        label: "Engineering",
        href: `/w/${workspace.slug}/p/ENG`,
        kind: "project",
        project: { projectId: project.id, projectKey: "ENG", iconKey: null },
      },
      { id: `space:${space.id}`, label: "Engineering space", href: `/w/${workspace.slug}/wiki/ENG`, kind: "space" },
    ]);
    // The project sidebar header reads the name from here (the project switcher is gone).
    expect(result.data.names).toEqual({ ENG: "Engineering" });

    // A non-member gets not_found rather than someone else's nav.
    await login(outsider);
    const denied = await starredNavAction({ ws: workspace.slug });
    expect(denied).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("lists open projects for the rail, starred first, without restricted or archived ones", async () => {
    const { owner, member, project, workspace } = await setup();
    const add = (key: string) => createProject({ workspaceId: workspace.id, key, name: key });
    await add("AAA");
    const starred = await add("ZZZ");
    const archived = await add("OLD");
    const restricted = await add("SEC");
    await db.update(projects).set({ archivedAt: new Date() }).where(eq(projects.id, archived.id));
    await db.insert(projectMembers).values({ projectId: restricted.id, userId: owner.id, role: "lead" });
    await restrictProject(restricted.id);
    await db.insert(stars).values({ userId: member.id, targetType: "project", targetId: starred.id });

    const { starredNavAction } = await import("@/app/actions/project-nav");
    await login(member);
    const result = await starredNavAction({ ws: workspace.slug });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.projects.map((row) => row.projectKey)).toEqual(["ZZZ", "AAA", project.key]);
  });

  it("rejects an unauthenticated caller", async () => {
    const { workspace } = await setup();
    const { starredNavAction } = await import("@/app/actions/project-nav");
    const result = await starredNavAction({ ws: workspace.slug });
    expect(result).toMatchObject({ ok: false, error: { code: "unauthorized" } });
  });
});

describe("projectNavAction", () => {
  it("reports triage availability and the open count for this project only", async () => {
    const { owner, outsider, workspace, project } = await setup();
    const { projectNavAction } = await import("@/app/actions/project-nav");
    await login(owner);

    const off = await projectNavAction({ ws: workspace.slug, projectKey: project.key });
    expect(off).toMatchObject({ ok: true, data: { triageEnabled: false, triageCount: 0 } });

    await db.update(projects).set({ triageEnabled: true }).where(eq(projects.id, project.id));
    const queued = await createTicket({ projectId: project.id });
    await db.update(tickets).set({ inTriage: true }).where(eq(tickets.id, queued.id));
    const on = await projectNavAction({ ws: workspace.slug, projectKey: project.key });
    expect(on).toMatchObject({ ok: true, data: { triageEnabled: true, triageCount: 1 } });

    // A non-member gets not_found rather than the project's badge data.
    await login(outsider);
    const denied = await projectNavAction({ ws: workspace.slug, projectKey: project.key });
    expect(denied).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("returns the active sprint for the sidebar's project card", async () => {
    const { owner, workspace, project } = await setup();
    const { projectNavAction } = await import("@/app/actions/project-nav");
    const { createSprint, startSprint } = await import("@/lib/sprints/lifecycle");
    await login(owner);

    const none = await projectNavAction({ ws: workspace.slug, projectKey: project.key });
    expect(none.ok && none.data.sprint).toBeNull();

    const sprint = await createSprint(
      {
        userId: owner.id,
        memberships: new Map([[workspace.id, "owner"]]),
        projectRoles: new Map(),
        restrictedProjects: new Set(),
        systemRole: "user",
      },
      workspace.id,
      project.key,
      { name: "Card sprint", startDate: "2026-12-28", endDate: "2027-01-10" },
    );
    await startSprint(
      {
        userId: owner.id,
        memberships: new Map([[workspace.id, "owner"]]),
        projectRoles: new Map(),
        restrictedProjects: new Set(),
        systemRole: "user",
      },
      workspace.id,
      project.key,
      sprint.id,
    );
    const active = await projectNavAction({ ws: workspace.slug, projectKey: project.key });
    expect(active.ok && active.data.sprint).toEqual({ name: "Card sprint", startDate: "2026-12-28", endDate: "2027-01-10" });
  });

  it("rejects invalid input and an unauthenticated caller", async () => {
    const { owner, workspace, project } = await setup();
    const { projectNavAction } = await import("@/app/actions/project-nav");
    const anonymous = await projectNavAction({ ws: workspace.slug, projectKey: project.key });
    expect(anonymous).toMatchObject({ ok: false, error: { code: "unauthorized" } });

    await login(owner);
    const invalid = await projectNavAction({ ws: workspace.slug });
    expect(invalid.ok).toBe(false);
  });
});

describe("homeNavAction", () => {
  it("returns the caller's Home counts for this workspace only", async () => {
    const { owner, outsider, workspace, project } = await setup();
    await createTicket({ projectId: project.id, assigneeId: owner.id });
    const { homeNavAction } = await import("@/app/actions/project-nav");
    await login(owner);
    const result = await homeNavAction({ ws: workspace.slug });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.assigned).toBe(1);
    expect(typeof result.data.watching).toBe("number");
    expect(typeof result.data.saved).toBe("number");

    // A non-member gets not_found rather than the workspace's counts.
    await login(outsider);
    expect(await homeNavAction({ ws: workspace.slug })).toMatchObject({ ok: false, error: { code: "not_found" } });
  });
});
