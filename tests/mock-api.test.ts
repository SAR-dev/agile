import { describe, expect, it } from "vitest";
import { formatDate, mockApi, parseIssueKey } from "@/lib/mock/api";

describe("mockApi", () => {
  it("lists workspaces and resolves them by slug", async () => {
    const workspaces = await mockApi.workspaces();
    expect(workspaces.map((workspace) => workspace.slug)).toEqual(["acme", "northwind"]);
    expect((await mockApi.workspace("acme"))?.name).toBe("Acme");
    expect(await mockApi.workspace("missing")).toBeUndefined();
  });

  it("scopes projects and issues to the requested workspace", async () => {
    const acme = await mockApi.workspace("acme");
    const northwind = await mockApi.workspace("northwind");
    expect(acme && (await mockApi.projects(acme.id)).map((project) => project.key)).toEqual(["ENG", "AUTH", "WEB"]);
    expect(northwind && (await mockApi.projects(northwind.id)).map((project) => project.key)).toEqual(["OPS"]);
    expect(northwind && (await mockApi.issues(northwind.id)).every((issue) => issue.projectKey === "OPS")).toBe(true);
  });

  it("resolves an issue by key and rejects keys from another workspace", async () => {
    const acme = await mockApi.workspace("acme");
    const northwind = await mockApi.workspace("northwind");
    expect(acme && (await mockApi.issue(acme.id, "ENG-42"))?.title).toBe("Six-box code input with paste support");
    expect(northwind && (await mockApi.issue(northwind.id, "ENG-42"))).toBeUndefined();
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
    expect(demo && (await mockApi.issues(demo.id, "DEMO")).length).toBeGreaterThan(0);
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
    expect((await mockApi.issueAttachments(acme.id, "ENG-42")).map((file) => file.name)).toEqual(["login-flow.png"]);
    expect((await mockApi.issueWatchers(acme.id, "ENG-42")).length).toBeGreaterThan(0);
    expect(await mockApi.issueChecklists(acme.id, "ENG-42")).toHaveLength(3);
    expect((await mockApi.issueChecklists(acme.id, "ENG-42"))[0]).toMatchObject({ done: true });
    expect(await mockApi.issueChecklists(acme.id, "ENG-999")).toEqual([]);
    expect((await mockApi.issueTemplates(acme.id, "ENG"))[0]).toMatchObject({ name: "Bug report", isDefault: true });
    expect((await mockApi.baselines(acme.id, "ENG"))[0]).toMatchObject({ name: "Monday scope", itemCount: 3 });
    expect((await mockApi.projectTemplates(acme.id))[0]).toMatchObject({ name: "Standard project", fieldCount: 2 });
    expect((await mockApi.automations(acme.id)).find((rule) => rule.trigger === "manual")).toMatchObject({ name: "Start work" });
    expect((await mockApi.automationRuns(acme.id))[0]).toMatchObject({ ruleName: "Bugs are high priority", status: "succeeded" });
    expect(await mockApi.page(acme.id, "AUTH", "pg-1")).toMatchObject({ verificationState: "verified" });
    expect((await mockApi.issueDevLinks(acme.id, "ENG-42"))[0]).toMatchObject({ kind: "pr", state: "open" });
    expect((await mockApi.integrations(acme.id))[0]).toMatchObject({ provider: "github", name: "Main repo" });
    expect((await mockApi.integrations(acme.id))[0]).not.toHaveProperty("secret");
    expect(await mockApi.issueDevLinks(acme.id, "ENG-999")).toEqual([]);
    expect((await mockApi.accessRequests(acme.id, "ENG"))[0]).toMatchObject({ status: "pending", userName: "Mina Park" });
    expect((await mockApi.automations(acme.id)).find((rule) => rule.trigger === "schedule")).toMatchObject({
      name: "Recurring: Bug report",
      nextRunAt: "2026-12-14T00:00:00Z",
    });
    expect(await mockApi.issueTemplates(northwind.id, "ENG")).toEqual([]);
    expect(await mockApi.issue(acme.id, "ENG-42")).toMatchObject({ checklistDone: 1, checklistTotal: 3 });
    expect(await mockApi.issueWatchers(acme.id, "ENG-999")).toEqual([]);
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
    expect(dashboard.myOpenIssues.every((issue) => issue.status !== "done")).toBe(true);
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

describe("parseIssueKey", () => {
  it("parses uppercase issue keys", () => {
    expect(parseIssueKey("ENG-42")).toEqual({ projectKey: "ENG", number: 42 });
    expect(parseIssueKey(" eng-7 ")).toEqual({ projectKey: "ENG", number: 7 });
  });

  it("rejects malformed keys", () => {
    expect(parseIssueKey("ENG42")).toBeNull();
    expect(parseIssueKey("42-ENG")).toBeNull();
    expect(parseIssueKey("")).toBeNull();
  });
});
