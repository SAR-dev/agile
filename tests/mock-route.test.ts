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
  it("serves every endpoint documented in README.md", async () => {
    expect(await data(["workspaces"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo"])).toMatchObject({ slug: "demo" });
    expect(await data(["me"])).toBeDefined();
    expect(await data(["workspaces", "demo", "projects"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "issues"], "?project=DEMO")).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "issue", "ENG-42"])).toMatchObject({ number: 42 });
    expect(await data(["workspaces", "demo", "spaces"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "pages", "DOCS"])).toBeInstanceOf(Array);
    expect(await data(["workspaces", "demo", "notifications"])).toBeInstanceOf(Array);
    expect(await data(["admin"])).toMatchObject({ counts: { users: expect.any(Number) } });
    expect(await data(["admin", "users"])).toBeInstanceOf(Array);
    expect(await data(["admin", "workspaces"])).toBeInstanceOf(Array);
    expect(await data(["admin", "audit"])).toBeInstanceOf(Array);
    expect(await data(["admin", "health"])).toMatchObject({ database: "ok" });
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

  it("applies the demo aliases to projects, issues and spaces", async () => {
    expect(await data(["workspaces", "demo", "issue", "DEMO-42"])).toMatchObject({ projectKey: "ENG", number: 42 });
    const pages = (await data(["workspaces", "demo", "pages", "DOCS"])) as Array<{ spaceKey: string }>;
    expect(pages.length).toBeGreaterThan(0);
    expect(pages.every((page) => page.spaceKey === "AUTH")).toBe(true);
  });

  it("returns not found instead of the workspace for unknown nested resources", async () => {
    expect((await get(["workspaces", "demo", "unknown"])).status).toBe(404);
    expect((await get(["workspaces", "missing"])).status).toBe(404);
    expect((await get(["workspaces", "demo", "issue", "NOPE-1"])).status).toBe(404);
    expect((await get(["invites", "unknown-token"])).status).toBe(404);
    expect((await get(["admin", "unknown"])).status).toBe(404);
    expect((await get(["nope"])).status).toBe(404);
  });
});
