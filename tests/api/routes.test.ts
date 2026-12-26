import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as feed } from "@/app/api/feed/[token]/route";
import { GET as getProject } from "@/app/api/v1/workspaces/[ws]/projects/[key]/route";
import { POST as startSprintRoute } from "@/app/api/v1/workspaces/[ws]/projects/[key]/sprints/[sprintId]/start/route";
import { POST as createSprintRoute, GET as listSprints } from "@/app/api/v1/workspaces/[ws]/projects/[key]/sprints/route";
import { GET as search } from "@/app/api/v1/workspaces/[ws]/search/route";
import { GET as getTicket, PATCH as patchTicket } from "@/app/api/v1/workspaces/[ws]/tickets/[ticketKey]/route";
import { POST as setStatus } from "@/app/api/v1/workspaces/[ws]/tickets/[ticketKey]/status/route";
import { DELETE as revokeTokenRoute } from "@/app/api/v1/workspaces/[ws]/tokens/[id]/route";
import { GET as listPagesRoute } from "@/app/api/v1/workspaces/[ws]/wiki/spaces/[space]/pages/route";
import { GET as listSpacesRoute } from "@/app/api/v1/workspaces/[ws]/wiki/spaces/route";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { pages, spaces } from "@/db/schema/wiki";
import { createToken, verifyToken } from "@/lib/api/tokens";
import { rotateFeedToken } from "@/lib/feeds/service";
import type { Ctx } from "@/lib/permissions/can";
import { formatTicketKey } from "@/lib/utils";
import { listStatuses } from "@/lib/workspaces/statuses";
import { resetTestDb } from "../factories/test-db";
import { createTicket, createTicketLink } from "../factories/tickets";
import { createMembership, createUser, createWorkspace, createProject as mkProject } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await mkProject({ workspaceId: workspace.id, key: "ENG" });
  const otherWorkspace = await createWorkspace({ ownerId: member.id });
  const ctxFor = (userId: string, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user" as const,
  });
  const ownerCtx = ctxFor(owner.id, "owner");
  const read = await createToken(ownerCtx, workspace.id, { name: "reader", scopes: ["read"] });
  const write = await createToken(ownerCtx, workspace.id, { name: "writer", scopes: ["write"] });
  return { owner, member, workspace, otherWorkspace, project, ownerCtx, read, write };
}

function req(plain: string, init: RequestInit = {}): Request {
  return new Request("http://localhost/api/v1/x", {
    ...init,
    headers: { authorization: `Bearer ${plain}`, "content-type": "application/json", ...(init.headers ?? {}) },
  });
}

const wsParams = <T extends object>(value: T) => ({ params: Promise.resolve(value) });

beforeEach(async () => {
  await resetTestDb();
});

describe("v1 ticket routes", () => {
  it("gets, patches and transitions an ticket; read tokens cannot write", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Nebula report" });
    const key = formatTicketKey("ENG", ticket.number);
    const routeParams = wsParams({ ws: s.workspace.slug, ticketKey: key });

    expect((await getTicket(req(s.read.plainToken), routeParams)).status).toBe(200);
    const detail = (await (await getTicket(req(s.read.plainToken), routeParams)).json()) as { key: string; title: string };
    expect(detail).toMatchObject({ key, title: "Nebula report" });
    expect((await getTicket(new Request("http://localhost/api/v1/x"), routeParams)).status).toBe(401);
    expect((await getTicket(req(s.read.plainToken), wsParams({ ws: s.otherWorkspace.slug, ticketKey: key }))).status).toBe(404);

    const patch = (plain: string) =>
      patchTicket(req(plain, { method: "PATCH", body: JSON.stringify({ title: "Nebula report v2" }) }), routeParams);
    expect((await patch(s.read.plainToken)).status).toBe(403);
    const patched = await patch(s.write.plainToken);
    expect(patched.status).toBe(200);
    expect(((await patched.json()) as { title: string }).title).toBe("Nebula report v2");

    const statuses = await listStatuses(s.ownerCtx, s.workspace.id);
    const doing = statuses.find((status) => status.key !== "todo");
    expect(doing).toBeTruthy();
    const transition = await setStatus(
      req(s.write.plainToken, { method: "POST", body: JSON.stringify({ status: doing?.key }) }),
      routeParams,
    );
    expect(transition.status).toBe(200);
    expect(((await transition.json()) as { status: string }).status).toBe(doing?.key);
  });

  it("refuses Done past open blockers over HTTP; leads confirm with confirmBlocked", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Blocked over HTTP" });
    const blocker = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "HTTP blocker" });
    await createTicketLink({ sourceId: blocker.id, targetId: ticket.id, type: "blocks", createdBy: s.owner.id });
    const key = formatTicketKey("ENG", ticket.number);
    const routeParams = wsParams({ ws: s.workspace.slug, ticketKey: key });
    const postStatus = (plain: string, body: object) => setStatus(req(plain, { method: "POST", body: JSON.stringify(body) }), routeParams);

    const refused = await postStatus(s.write.plainToken, { status: "done" });
    expect(refused.status).toBe(400);
    const refusedBody = (await refused.json()) as { error: { code: string; fields?: Record<string, string> } };
    expect(refusedBody.error.fields).toMatchObject({ status: "blocked_by_open_tickets" });

    // The PATCH route honours the same lead override (owner token = lead).
    const patched = await patchTicket(
      req(s.write.plainToken, { method: "PATCH", body: JSON.stringify({ status: "done", confirmBlocked: true }) }),
      routeParams,
    );
    expect(patched.status).toBe(200);
    expect(((await patched.json()) as { status: string }).status).toBe("done");
  });
});

describe("v1 project/sprint/search routes", () => {
  it("reads one project, creates/starts/lists sprints (write scope enforced)", async () => {
    const s = await setup();
    const projectParams = wsParams({ ws: s.workspace.slug, key: "ENG" });
    const projectRes = await getProject(req(s.read.plainToken), projectParams);
    expect(projectRes.status).toBe(200);
    expect(((await projectRes.json()) as { key: string }).key).toBe("ENG");

    const create = (plain: string) =>
      createSprintRoute(
        req(plain, { method: "POST", body: JSON.stringify({ name: "Sprint 1", startDate: "2026-12-14", endDate: "2026-12-27" }) }),
        projectParams,
      );
    expect((await create(s.read.plainToken)).status).toBe(403);
    const created = await create(s.write.plainToken);
    expect(created.status).toBe(201);
    const sprint = (await created.json()) as { id: string; name: string; state: string };
    expect(sprint).toMatchObject({ name: "Sprint 1", state: "planned" });

    const started = await startSprintRoute(
      req(s.write.plainToken, { method: "POST", body: "{}" }),
      wsParams({ ws: s.workspace.slug, key: "ENG", sprintId: sprint.id }),
    );
    expect(started.status).toBe(200);
    expect(((await started.json()) as { state: string }).state).toBe("active");

    const list = await listSprints(req(s.read.plainToken), projectParams);
    expect(list.status).toBe(200);
    const rows = (await list.json()) as { id: string }[];
    expect(rows.map((row) => row.id)).toContain(sprint.id);
  });

  it("searches tickets by text and requires a token", async () => {
    const s = await setup();
    await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Zebra migration plan" });
    const found = await search(
      new Request(`http://localhost/api/v1/workspaces/${s.workspace.slug}/search?q=Zebra`, {
        headers: { authorization: `Bearer ${s.read.plainToken}` },
      }),
      wsParams({ ws: s.workspace.slug }),
    );
    expect(found.status).toBe(200);
    expect(JSON.stringify(await found.json())).toContain("Zebra migration plan");

    const unauthenticated = await search(new Request("http://localhost/api/v1/x?q=Zebra"), wsParams({ ws: s.workspace.slug }));
    expect(unauthenticated.status).toBe(401);
  });
});

describe("v1 token revoke route", () => {
  it("refuses token revoke over HTTP from an API-token context", async () => {
    const s = await setup();
    const victim = await createToken(s.ownerCtx, s.workspace.id, { name: "victim", scopes: ["read"] });
    expect(await verifyToken(victim.plainToken)).not.toBeNull();

    const res = await revokeTokenRoute(
      req(s.write.plainToken, { method: "DELETE" }),
      wsParams({ ws: s.workspace.slug, id: victim.token.id }),
    );
    // Token management is refused for API-token contexts (a leaked write
    // token must not be able to revoke/mint its replacements away).
    expect(res.status).toBe(403);
    expect(await verifyToken(victim.plainToken)).not.toBeNull();
  });
});

describe("v1 wiki routes", () => {
  it("lists spaces and the page tree", async () => {
    const s = await setup();
    const [space] = await db
      .insert(spaces)
      .values({ workspaceId: s.workspace.id, key: "docs", name: "Docs", createdBy: s.owner.id })
      .returning();
    if (!space) throw new Error("space insert failed");
    await db.insert(pages).values([
      { spaceId: space.id, title: "Getting started", rank: "a0", createdBy: s.owner.id },
      { spaceId: space.id, title: "Advanced", rank: "a1", createdBy: s.owner.id },
    ]);

    const spacesRes = await listSpacesRoute(req(s.read.plainToken), wsParams({ ws: s.workspace.slug }));
    expect(spacesRes.status).toBe(200);
    expect(JSON.stringify(await spacesRes.json())).toContain("docs");

    const pagesRes = await listPagesRoute(req(s.read.plainToken), wsParams({ ws: s.workspace.slug, space: "docs" }));
    expect(pagesRes.status).toBe(200);
    const tree = (await pagesRes.json()) as { title: string }[];
    expect(tree.map((node) => node.title)).toContain("Getting started");
  });
});

describe("personal feed route", () => {
  it("serves the calendar for a valid token (with and without .ics) and 404s unknown/deactivated", async () => {
    const s = await setup();
    const token = await rotateFeedToken(s.ownerCtx);
    const paramsFor = (value: string) => ({ params: Promise.resolve({ token: value }) });

    const plain = await feed(new Request("http://localhost/api/feed/x"), paramsFor(token));
    expect(plain.status).toBe(200);
    expect(plain.headers.get("content-type")).toContain("text/calendar");
    expect(await plain.text()).toContain("BEGIN:VCALENDAR");

    const suffixed = await feed(new Request("http://localhost/api/feed/x.ics"), paramsFor(`${token}.ics`));
    expect(suffixed.status).toBe(200);

    expect((await feed(new Request("http://localhost/api/feed/nope"), paramsFor("not-a-real-token"))).status).toBe(404);

    await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, s.owner.id));
    expect((await feed(new Request("http://localhost/api/feed/x"), paramsFor(token))).status).toBe(404);
  });
});
