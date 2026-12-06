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
    expect(demo && (await mockApi.project(demo.id, "DEMO"))?.key).toBe("DEMO");
    expect(demo && (await mockApi.issues(demo.id, "DEMO")).length).toBeGreaterThan(0);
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
