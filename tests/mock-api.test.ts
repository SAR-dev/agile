import { describe, expect, it } from "vitest";
import { formatDate, mockApi, parseTicketKey } from "@/lib/mock/api";

describe("mockApi", () => {
  it("lists workspaces and resolves them by slug", async () => {
    const workspaces = await mockApi.workspaces();
    expect(workspaces.map((workspace) => workspace.slug)).toEqual(["acme", "northwind"]);
    expect((await mockApi.workspace("acme"))?.name).toBe("Acme");
    expect(await mockApi.workspace("missing")).toBeUndefined();
  });

  it("scopes projects and tickets to the requested workspace", async () => {
    const acme = await mockApi.workspace("acme");
    const northwind = await mockApi.workspace("northwind");
    expect(acme && (await mockApi.projects(acme.id)).map((project) => project.key)).toEqual(["ENG", "AUTH", "WEB"]);
    expect(northwind && (await mockApi.projects(northwind.id)).map((project) => project.key)).toEqual(["OPS"]);
    expect(northwind && (await mockApi.tickets(northwind.id)).every((ticket) => ticket.projectKey === "OPS")).toBe(true);
  });

  it("never serves another workspace's meetings", async () => {
    const northwind = await mockApi.workspace("northwind");
    if (!northwind) throw new Error("fixture workspace missing");
    expect(await mockApi.workspaceMeetings(northwind.id)).toEqual([]);
    expect(await mockApi.workspaceMeetings(northwind.id, "ENG")).toEqual([]);
  });

  it("resolves an ticket by key and rejects keys from another workspace", async () => {
    const acme = await mockApi.workspace("acme");
    const northwind = await mockApi.workspace("northwind");
    expect(acme && (await mockApi.ticket(acme.id, "ENG-42"))?.title).toBe("Six-box code input with paste support");
    expect(northwind && (await mockApi.ticket(northwind.id, "ENG-42"))).toBeUndefined();
  });

  it("pages comment roots newest-first and previews the latest two replies", async () => {
    const acme = await mockApi.workspace("acme");
    if (!acme) throw new Error("fixture workspace missing");
    const page1 = await mockApi.comments(acme.id, "ENG-42");
    expect(page1?.roots).toHaveLength(20);
    expect(page1?.hasMore).toBe(true);
    expect(page1?.nextCursor).toBeTruthy();
    const threaded = page1?.roots.find((root) => root.id === "c-eng42-23");
    expect(threaded?.replyCount).toBe(5);
    expect(threaded?.replies.map((reply) => reply.id)).toEqual(["c-eng42-r3", "c-eng42-r4"]);
    expect(threaded?.repliesNextCursor).toBeTruthy();

    const page2 = await mockApi.comments(acme.id, "ENG-42", { cursor: page1?.nextCursor });
    expect(page2?.roots).toHaveLength(4);
    expect(page2?.hasMore).toBe(false);
    expect(page2?.roots.some((root) => page1?.roots.some((known) => known.id === root.id))).toBe(false);
    expect(await mockApi.comments(acme.id, "ENG-999")).toBeUndefined();
    expect(await mockApi.comments("ws-missing", "ENG-42")).toBeUndefined();
  });

  it("pages older replies and resolves a comment permalink target", async () => {
    const acme = await mockApi.workspace("acme");
    if (!acme) throw new Error("fixture workspace missing");
    const first = await mockApi.comments(acme.id, "ENG-42");
    const threaded = first?.roots.find((root) => root.id === "c-eng42-23");
    const older = await mockApi.commentReplies(acme.id, "ENG-42", "c-eng42-23", { cursor: threaded?.repliesNextCursor });
    expect(older?.replies.map((reply) => reply.id)).toEqual(["c-eng42-r0", "c-eng42-r1", "c-eng42-r2"]);
    expect(older?.hasMore).toBe(false);
    expect(await mockApi.commentReplies(acme.id, "ENG-42", "unknown")).toBeUndefined();

    const focused = await mockApi.comments(acme.id, "ENG-42", { commentId: "c-eng42-r0" });
    expect(focused?.focus).toEqual({ rootId: "c-eng42-23", commentId: "c-eng42-r0" });
    expect(focused?.roots.find((root) => root.id === "c-eng42-23")?.replies.map((reply) => reply.id)).toEqual([
      "c-eng42-r0",
      "c-eng42-r3",
      "c-eng42-r4",
    ]);
    const outside = await mockApi.comments(acme.id, "ENG-42", { commentId: "c-eng42-0" });
    expect(outside?.roots.at(-1)?.id).toBe("c-eng42-0");
    expect(outside?.focus).toEqual({ rootId: "c-eng42-0", commentId: "c-eng42-0" });
  });

  it("keeps the pinned and closed threads out of the open list", async () => {
    const acme = await mockApi.workspace("acme");
    if (!acme) throw new Error("fixture workspace missing");
    const first = await mockApi.comments(acme.id, "ENG-42");
    expect(first?.pinned).toMatchObject({ id: "c-eng42-pinned", pinnedBy: { name: expect.any(String) } });
    expect(first?.closedCount).toBe(1);
    const second = await mockApi.comments(acme.id, "ENG-42", { cursor: first?.nextCursor });
    expect(second?.pinned).toBeNull();
    const openIds = [...(first?.roots ?? []), ...(second?.roots ?? [])].map((root) => root.id);
    expect(openIds).not.toContain("c-eng42-pinned");
    expect(openIds).not.toContain("c-eng42-closed");

    const closed = await mockApi.closedComments(acme.id, "ENG-42");
    expect(closed?.roots.map((root) => root.id)).toEqual(["c-eng42-closed"]);
    expect(closed?.roots[0]?.resolvedBy?.name).toBeTruthy();
    expect(await mockApi.closedComments(acme.id, "ENG-999")).toBeUndefined();
    expect(await mockApi.closedComments("ws-missing", "ENG-42")).toBeUndefined();
    expect((await mockApi.closedComments(acme.id, "ENG-43"))?.roots).toEqual([]);
  });

  it("flags a permalink into a pinned or closed thread", async () => {
    const acme = await mockApi.workspace("acme");
    if (!acme) throw new Error("fixture workspace missing");
    const commentId = "c-eng42-closed-r0";
    const open = await mockApi.comments(acme.id, "ENG-42", { commentId });
    expect(open?.focus).toEqual({ rootId: "c-eng42-closed", commentId, closed: true });
    expect(open?.roots.some((root) => root.id === "c-eng42-closed")).toBe(false);
    expect((await mockApi.closedComments(acme.id, "ENG-42", { commentId }))?.focus?.closed).toBe(true);
    const pinned = await mockApi.comments(acme.id, "ENG-42", { commentId: "c-eng42-pinned" });
    expect(pinned?.focus?.pinned).toBe(true);
    expect(pinned?.roots.some((root) => root.id === "c-eng42-pinned")).toBe(false);
  });

  it("filters wiki pages by space and workspace", async () => {
    const acme = await mockApi.workspace("acme");
    expect(acme && (await mockApi.pages(acme.id, "AUTH")).every((page) => page.spaceKey === "AUTH")).toBe(true);
    expect(acme && (await mockApi.pages(acme.id, "AUTH")).length).toBe(3);
  });

  it("returns notifications only for the requested workspace", async () => {
    const northwind = await mockApi.workspace("northwind");
    expect(northwind && (await mockApi.notifications(northwind.id))).toEqual([]);
  });

  it("maps the seeded demo workspace and project onto mock fixtures", async () => {
    const demo = await mockApi.workspace("demo");
    expect(demo?.slug).toBe("demo");
    expect(demo && (await mockApi.project(demo.id, "DEMO"))?.key).toBe("ENG");
    expect(demo && (await mockApi.tickets(demo.id, "DEMO")).length).toBeGreaterThan(0);
  });

  it("serves planning fixtures scoped by workspace and project", async () => {
    const acme = await mockApi.workspace("acme");
    const northwind = await mockApi.workspace("northwind");
    if (!acme || !northwind) throw new Error("fixture workspaces missing");
    expect((await mockApi.statuses(acme.id)).map((status) => status.key)).toContain("in_review");
    expect(await mockApi.statuses(northwind.id)).toEqual([]);
    expect((await mockApi.fields(acme.id, "ENG")).map((field) => field.key)).toEqual(["severity", "reviewer"]);
    expect((await mockApi.releases(acme.id, "ENG"))[0]).toMatchObject({ name: "v1.0 Launch" });
    expect((await mockApi.tokens(acme.id))[0]?.prefix).toBe("agt_demo1234");
    expect(await mockApi.worklogs(acme.id, "ENG-42")).toHaveLength(2);
    expect(await mockApi.worklogs(acme.id, "ENG-999")).toEqual([]);
    expect((await mockApi.ticketAttachments(acme.id, "ENG-42")).map((file) => file.name)).toEqual(["login-flow.png"]);
    expect((await mockApi.ticketWatchers(acme.id, "ENG-42")).length).toBeGreaterThan(0);
    expect(await mockApi.ticketChecklists(acme.id, "ENG-42")).toHaveLength(3);
    expect((await mockApi.ticketChecklists(acme.id, "ENG-42"))[0]).toMatchObject({ done: true });
    expect(await mockApi.ticketChecklists(acme.id, "ENG-999")).toEqual([]);
    expect((await mockApi.ticketTemplates(acme.id, "ENG"))[0]).toMatchObject({ name: "Bug report", isDefault: true });
    expect((await mockApi.baselines(acme.id, "ENG"))[0]).toMatchObject({ name: "Monday scope", itemCount: 3 });
    expect((await mockApi.meetings(acme.id, "ENG"))[0]).toMatchObject({
      title: "Sprint planning",
      meetingDate: "2026-12-16",
      attachmentCount: 2,
    });
    expect(await mockApi.meetings(acme.id, "ZZZ")).toEqual([]);
    // Workspace meetings include untagged ones; the project tag is only a filter.
    expect((await mockApi.workspaceMeetings(acme.id)).map((meeting) => meeting.id)).toEqual(["mt-1", "mt-2", "mt-3"]);
    expect((await mockApi.workspaceMeetings(acme.id)).find((meeting) => meeting.id === "mt-3")).toMatchObject({ projectKey: null });
    expect((await mockApi.workspaceMeetings(acme.id, "ENG")).map((meeting) => meeting.id)).toEqual(["mt-1", "mt-2"]);
    expect(await mockApi.workspaceMeetings(acme.id, "ZZZ")).toEqual([]);
    expect((await mockApi.projectTemplates(acme.id))[0]).toMatchObject({ name: "Standard project", fieldCount: 2 });
    expect((await mockApi.automations(acme.id)).find((rule) => rule.trigger === "manual")).toMatchObject({ name: "Start work" });
    expect((await mockApi.automationRuns(acme.id))[0]).toMatchObject({ ruleName: "Bugs are high priority", status: "succeeded" });
    expect(await mockApi.page(acme.id, "AUTH", "pg-1")).toMatchObject({ verificationState: "verified" });
    expect((await mockApi.ticketDevLinks(acme.id, "ENG-42"))[0]).toMatchObject({ kind: "pr", state: "open" });
    expect((await mockApi.integrations(acme.id))[0]).toMatchObject({ provider: "github", name: "Main repo" });
    expect((await mockApi.integrations(acme.id))[0]).not.toHaveProperty("secret");
    expect(await mockApi.ticketDevLinks(acme.id, "ENG-999")).toEqual([]);
    expect((await mockApi.accessRequests(acme.id, "ENG"))[0]).toMatchObject({ status: "pending", userName: "Mina Park" });
    expect((await mockApi.automations(acme.id)).find((rule) => rule.trigger === "schedule")).toMatchObject({
      name: "Recurring: Bug report",
      nextRunAt: "2026-12-14T00:00:00Z",
    });
    expect(await mockApi.ticketTemplates(northwind.id, "ENG")).toEqual([]);
    expect(await mockApi.ticket(acme.id, "ENG-42")).toMatchObject({ checklistDone: 1, checklistTotal: 3 });
    expect(await mockApi.ticketWatchers(acme.id, "ENG-999")).toEqual([]);
    expect((await mockApi.templates(acme.id)).some((template) => template.isBuiltin)).toBe(true);
    expect(await mockApi.templates(northwind.id)).toEqual([]);
  });

  it("derives the roadmap and dashboard from the same fixtures", async () => {
    const demo = await mockApi.workspace("demo");
    if (!demo) throw new Error("fixture workspace missing");
    const roadmap = await mockApi.roadmap(demo.id, "DEMO");
    expect(roadmap.releases).toHaveLength(2);
    expect(roadmap.epics.every((epic) => epic.total >= epic.done)).toBe(true);
    const dashboard = await mockApi.dashboard(demo.id);
    expect(dashboard.myOpenTickets.every((ticket) => ticket.status !== "done")).toBe(true);
    expect(dashboard.savedViews.length).toBeGreaterThan(0);
  });

  it("serves admin activity aggregates matching the real service shapes", async () => {
    const activity = await mockApi.adminActivity();
    expect(activity.summary.activeUsers30d).toBeGreaterThanOrEqual(activity.summary.activeUsers1d);
    expect(activity.summary.dormantCount).toBe(activity.summary.dormantUsers.length);
    expect(activity.recentSessions.length).toBeGreaterThan(0);
    expect(activity.wiki.topPages[0]?.views).toBeGreaterThan(0);
    expect(activity.staleTokens.count).toBe(activity.staleTokens.tokens.length);
    expect(activity.staleTokens.tokens[0]?.lastUsedAt).toBeNull();
  });

  it("formats dates deterministically in UTC", () => {
    expect(formatDate("2026-12-06T10:00:00Z")).toBe("Dec 6");
  });
});

describe("parseTicketKey", () => {
  it("parses uppercase ticket keys", () => {
    expect(parseTicketKey("ENG-42")).toEqual({ projectKey: "ENG", number: 42 });
    expect(parseTicketKey(" eng-7 ")).toEqual({ projectKey: "ENG", number: 7 });
  });

  it("rejects malformed keys", () => {
    expect(parseTicketKey("ENG42")).toBeNull();
    expect(parseTicketKey("42-ENG")).toBeNull();
    expect(parseTicketKey("")).toBeNull();
  });
});
