import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/mock/[...path]/route";

type Payload = { ok: boolean; data?: unknown; error?: { code: string } };

async function get(path: string[], search = ""): Promise<{ status: number; body: Payload }> {
  const response = await GET(new Request(`http://localhost/api/mock/${path.join("/")}${search}`), {
    params: Promise.resolve({ path }),
  });
  return { status: response.status, body: (await response.json()) as Payload };
}

async function data(path: string[], search = ""): Promise<unknown> {
  const result = await get(path, search);
  expect(result.status, path.join("/")).toBe(200);
  return result.body.data;
}

describe("GET /api/mock/[...path]", () => {
  it("serves every endpoint documented in docs/mock-api.md", async () => {
    expect(await data(["workspaces"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo"])).toMatchObject({ slug: "demo" });
    expect(await data(["me"])).toBeDefined();
    expect(await data(["workspaces", "demo", "projects"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "tickets"], "?project=DEMO")).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "ticket", "ENG-42"])).toMatchObject({ number: 42 });
    expect(await data(["workspaces", "demo", "ticket", "ENG-42", "comments"])).toMatchObject({ hasMore: true, roots: expect.any(Array) });
    expect(await data(["workspaces", "demo", "ticket", "ENG-42", "comments", "closed"])).toMatchObject({
      roots: [{ id: "c-eng42-closed" }],
      hasMore: false,
    });
    expect(await data(["workspaces", "demo", "ticket", "ENG-42", "comments", "c-eng42-23", "replies"])).toMatchObject({
      replies: expect.any(Array),
      hasMore: false,
    });
    expect(await data(["workspaces", "demo", "spaces"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "pages", "DOCS"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "notifications"])).toBeInstanceOf(Array);
    expect(await data(["admin"])).toMatchObject({ counts: { users: expect.any(Number) } });
    expect(await data(["admin", "users"])).toBeInstanceOf(Array);
    expect(await data(["admin", "workspaces"])).toBeInstanceOf(Array);
    expect(await data(["admin", "audit"])).toBeInstanceOf(Array);
    expect(await data(["admin", "health"])).toMatchObject({ database: "ok" });
    expect(await data(["admin", "activity"])).toMatchObject({
      summary: { activeUsers30d: expect.any(Number) },
      staleTokens: { count: expect.any(Number) },
    });
    expect(await data(["announcements"])).toBeInstanceOf(Array);
  });

  it("serves every workspace-scoped resource of the mock API", async () => {
    expect(await data(["workspaces", "demo", "people"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "projects", "ENG"])).toMatchObject({ key: "ENG" });
    expect(await data(["workspaces", "demo", "spaces", "AUTH"])).toMatchObject({ key: "AUTH" });
    expect(await data(["workspaces", "demo", "pages"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "pages", "AUTH", "pg-1"])).toMatchObject({ id: "pg-1" });
    expect(await data(["workspaces", "demo", "pages", "AUTH", "pg-1", "versions"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "members"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "invites"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "sessions"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "storage"])).toMatchObject({ usedBytes: expect.any(Number) });
    expect(await data(["invites", "invite-demo-token"])).toMatchObject({ token: "invite-demo-token" });
  });

  it("404s unknown comment workspaces, tickets and roots, and falls back on a bad cursor", async () => {
    expect((await get(["workspaces", "missing", "ticket", "ENG-42", "comments"])).status).toBe(404);
    expect((await get(["workspaces", "demo", "ticket", "ENG-999", "comments"])).status).toBe(404);
    expect((await get(["workspaces", "demo", "ticket", "ENG-999", "comments", "closed"])).status).toBe(404);
    expect((await get(["workspaces", "demo", "ticket", "ENG-42", "comments", "unknown", "replies"])).status).toBe(404);
    expect((await get(["workspaces", "demo", "ticket", "ENG-42", "comments"], "?cursor=tampered")).body).toMatchObject({ ok: true });
    expect(await data(["workspaces", "demo", "ticket", "ENG-43", "comments"])).toMatchObject({ roots: [], hasMore: false });
  });

  it("applies the demo aliases to projects, tickets and spaces", async () => {
    expect(await data(["workspaces", "demo", "ticket", "DEMO-42"])).toMatchObject({ projectKey: "ENG", number: 42 });
    const pages = (await data(["workspaces", "demo", "pages", "DOCS"])) as Array<{ spaceKey: string }>;
    expect(pages.length).toBeGreaterThan(0);
    expect(pages.every((page) => page.spaceKey === "AUTH")).toBe(true);
  });

  it("serves the planning surface added since the original fixture list", async () => {
    const statuses = (await data(["workspaces", "demo", "statuses"])) as { key: string; category: string }[];
    expect(statuses[0]).toMatchObject({ key: "todo", category: "todo" });
    expect(statuses.some((status) => status.key === "in_review" && status.category === "doing")).toBe(true);
    const types = (await data(["workspaces", "demo", "types"])) as { key: string; parentRule: string }[];
    expect(types[0]).toMatchObject({ key: "epic", parentRule: "none" });
    const firstOf = async (path: string[]) => ((await data(path)) as Record<string, unknown>[])[0];
    expect(await firstOf(["workspaces", "demo", "projects", "ENG", "fields"])).toMatchObject({ key: "severity", kind: "select" });
    expect(await firstOf(["workspaces", "demo", "projects", "ENG", "ticket-templates"])).toMatchObject({
      name: "Bug report",
      typeKey: "bug",
    });
    expect(await firstOf(["workspaces", "demo", "projects", "ENG", "baselines"])).toMatchObject({ name: "Monday scope" });
    expect(await firstOf(["workspaces", "demo", "projects", "ENG", "meetings"])).toMatchObject({ title: "Sprint planning" });
    expect(((await data(["workspaces", "demo", "meetings"])) as { id: string }[]).map((meeting) => meeting.id)).toEqual([
      "mt-1",
      "mt-2",
      "mt-3",
    ]);
    expect(((await data(["workspaces", "demo", "meetings"], "?project=ENG")) as { id: string }[]).map((meeting) => meeting.id)).toEqual([
      "mt-1",
      "mt-2",
    ]);
    expect(await firstOf(["workspaces", "demo", "projects", "ENG", "access-requests"])).toMatchObject({ status: "pending" });
    expect(await firstOf(["workspaces", "demo", "project-templates"])).toMatchObject({ name: "Standard project" });
    expect(await firstOf(["workspaces", "demo", "integrations"])).toMatchObject({ provider: "github" });
    expect(await firstOf(["workspaces", "demo", "automation-runs"])).toMatchObject({ trigger: "ticket.created", status: "succeeded" });
    expect(await firstOf(["workspaces", "demo", "projects", "ENG", "releases"])).toMatchObject({ name: "v1.0 Launch", state: "active" });
    expect(await firstOf(["workspaces", "demo", "projects", "ENG", "components"])).toMatchObject({ name: "Authentication" });
    expect(await data(["workspaces", "demo", "projects", "ENG", "labels"])).toBeInstanceOf(Array);
    expect(await firstOf(["workspaces", "demo", "projects", "ENG", "sprints"])).toMatchObject({ state: "active" });
    const members = (await data(["workspaces", "demo", "projects", "ENG", "members"])) as { role: string }[];
    expect(members.some((member) => member.role === "viewer")).toBe(true);
    const roadmap = (await data(["workspaces", "demo", "projects", "ENG", "roadmap"])) as { releases: { name: string }[] };
    expect(roadmap.releases[0]).toMatchObject({ name: "v1.0 Launch" });
    expect(await firstOf(["workspaces", "demo", "ticket", "ENG-42", "worklogs"])).toMatchObject({ minutes: 90 });
    const savedFilters = (await data(["workspaces", "demo", "saved-filters"])) as { label: string; shared: boolean }[];
    expect(savedFilters.some((filter) => filter.label === "Team bugs" && filter.shared)).toBe(true);
    expect(await firstOf(["workspaces", "demo", "tokens"])).toMatchObject({
      name: "ci",
      prefix: "agt_demo1234",
      scopes: ["read", "write"],
    });
    expect(await firstOf(["workspaces", "demo", "webhooks"])).toMatchObject({ url: "https://example.com/hooks/agile" });
    expect(await firstOf(["workspaces", "demo", "deliveries"])).toMatchObject({ event: "ticket.created", status: "delivered" });
    expect(await firstOf(["workspaces", "demo", "automations"])).toMatchObject({ name: "Bugs are high priority" });
  });

  it("serves ticket attachments, watchers and wiki templates", async () => {
    expect(await data(["workspaces", "demo", "ticket", "ENG-42", "attachments"])).toEqual([
      expect.objectContaining({ name: "login-flow.png", attachedTo: "ENG-42" }),
    ]);
    expect(await data(["workspaces", "demo", "ticket", "ENG-999", "attachments"])).toEqual([]);
    const devlinks = (await data(["workspaces", "demo", "ticket", "ENG-42", "devlinks"])) as { kind: string }[];
    expect(devlinks).toHaveLength(3);
    expect(devlinks.map((link) => link.kind)).toContain("deployment");
    const listed = (await data(["workspaces", "demo", "tickets"])) as { id: string; gitStatus: unknown }[];
    expect(listed.find((ticket) => ticket.id === "i-42")?.gitStatus).toEqual({ kind: "pr", state: "open", alert: null });
    expect(listed.find((ticket) => ticket.id !== "i-42")?.gitStatus).toBeNull();
    expect(await data(["workspaces", "demo", "ticket", "ENG-999", "devlinks"])).toEqual([]);
    const checklists = (await data(["workspaces", "demo", "ticket", "ENG-42", "checklists"])) as { label: string; done: boolean }[];
    expect(checklists).toHaveLength(3);
    expect(checklists[0]?.done).toBe(true);
    expect(await data(["workspaces", "demo", "ticket", "ENG-999", "checklists"])).toEqual([]);
    const watchers = (await data(["workspaces", "demo", "ticket", "ENG-42", "watchers"])) as { name: string }[];
    expect(watchers.map((watcher) => watcher.name)).toContain("Ana Novak");
    expect(await data(["workspaces", "demo", "ticket", "ENG-999", "watchers"])).toEqual([]);
    const templates = (await data(["workspaces", "demo", "templates"])) as { name: string; isBuiltin: boolean }[];
    expect(templates.some((template) => template.name === "Meeting notes" && template.isBuiltin)).toBe(true);
    const notifications = (await data(["workspaces", "demo", "notifications"])) as { kind: string; type: string }[];
    // Kinds mirror the real NotificationView union (no invented "commented").
    expect(notifications.every((n) => ["mention", "assigned", "reply", "status", "page"].includes(n.kind))).toBe(true);
    expect(notifications.some((n) => n.type === "commented" && n.kind === "status")).toBe(true);
    // Unknown workspaces scope to nothing rather than leaking the fixtures.
    expect((await get(["workspaces", "nope", "notifications"])).status).toBe(404);
    expect((await get(["workspaces", "nope", "members"])).status).toBe(404);
  });

  it("serves the dashboard aggregate and substring search", async () => {
    const dashboard = (await data(["workspaces", "demo", "dashboard"])) as {
      myOpenTickets: { title: string }[];
      sprints: { state: string }[];
    };
    expect(dashboard.myOpenTickets.length).toBeGreaterThan(0);
    expect(dashboard.sprints.every((sprint) => sprint.state === "active")).toBe(true);

    const hits = (await data(["workspaces", "demo", "search"], "?q=login")) as {
      tickets: { title: string }[];
      ticketTotal: number;
      pageTotal: number;
    };
    expect(hits.tickets.some((ticket) => ticket.title.includes("login"))).toBe(true);
    expect(hits.ticketTotal).toBe(hits.tickets.length);
  });

  it("returns not found instead of the workspace for unknown nested resources", async () => {
    expect((await get(["workspaces", "demo", "unknown"])).status).toBe(404);
    expect((await get(["workspaces", "missing"])).status).toBe(404);
    expect((await get(["workspaces", "demo", "ticket", "NOPE-1"])).status).toBe(404);
    expect((await get(["invites", "unknown-token"])).status).toBe(404);
    expect((await get(["admin", "unknown"])).status).toBe(404);
    expect((await get(["nope"])).status).toBe(404);
  });
});

describe("mock workspace scoping", () => {
  it("scopes members/invites/storage to their workspace and 404s unknown version pages", async () => {
    const members = (await data(["workspaces", "demo", "members"])) as unknown[];
    expect(members.length).toBeGreaterThan(0);
    expect(await data(["workspaces", "northwind", "members"])).toEqual([]);
    expect(await data(["workspaces", "northwind", "invites"])).toEqual([]);
    const storage = (await data(["workspaces", "demo", "storage"])) as { files: unknown[]; usedBytes: number };
    expect(storage.files.length).toBeGreaterThan(0);
    expect(storage.usedBytes).toBeGreaterThan(0);
    expect(await data(["workspaces", "northwind", "storage"])).toEqual({ files: [], usedBytes: 0 });
    const versions = (await data(["workspaces", "demo", "pages", "AUTH", "pg-1", "versions"])) as unknown[];
    expect(versions.length).toBeGreaterThan(0);
    expect((await get(["workspaces", "demo", "pages", "AUTH", "no-such-page", "versions"])).status).toBe(404);
  });
});
