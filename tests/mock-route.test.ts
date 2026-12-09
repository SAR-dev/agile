import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/mock/[...path]/route";

type Payload = { ok: boolean; data?: unknown; error?: { code: string } };

async function get(path: string[], search = ""): Promise<{ status: number; body: Payload }> {
  const response = await GET(new Request(`http://localhost/api/mock/${path.join("/")}${search}`), {
    params: Promise.resolve({ path }),
  });
  return { status: response.status, body: (await response.json()) as Payload };
}

describe("GET /api/mock/[...path]", () => {
  it("serves every endpoint documented in README.md", async () => {
    expect((await get(["workspaces"])).status).toBe(200);
    expect((await get(["workspaces", "demo"])).body.data).toMatchObject({ slug: "demo" });
    expect((await get(["me"])).status).toBe(200);
    expect(Array.isArray((await get(["workspaces", "demo", "projects"])).body.data)).toBe(true);
    expect(Array.isArray((await get(["workspaces", "demo", "issues"], "?project=DEMO")).body.data)).toBe(true);
    expect((await get(["workspaces", "demo", "issue", "ENG-42"])).body.data).toMatchObject({ number: 42 });
    expect(Array.isArray((await get(["workspaces", "demo", "spaces"])).body.data)).toBe(true);
    expect(Array.isArray((await get(["workspaces", "demo", "pages", "DOCS"])).body.data)).toBe(true);
    expect(Array.isArray((await get(["workspaces", "demo", "notifications"])).body.data)).toBe(true);
    expect((await get(["admin"])).body.data).toMatchObject({ counts: { users: expect.any(Number) } });
    expect(Array.isArray((await get(["admin", "users"])).body.data)).toBe(true);
    expect(Array.isArray((await get(["admin", "workspaces"])).body.data)).toBe(true);
    expect(Array.isArray((await get(["admin", "audit"])).body.data)).toBe(true);
    expect((await get(["admin", "health"])).body.data).toMatchObject({ database: "ok" });
    expect(Array.isArray((await get(["announcements"])).body.data)).toBe(true);
  });

  it("applies the demo aliases to projects, issues and spaces", async () => {
    const issue = await get(["workspaces", "demo", "issue", "DEMO-42"]);
    expect(issue.body.data).toMatchObject({ projectKey: "ENG", number: 42 });
    const pages = (await get(["workspaces", "demo", "pages", "DOCS"])).body.data as Array<{ spaceKey: string }>;
    expect(pages.length).toBeGreaterThan(0);
    expect(pages.every((page) => page.spaceKey === "AUTH")).toBe(true);
  });

  it("returns not found instead of the workspace for unknown nested resources", async () => {
    expect((await get(["workspaces", "demo", "unknown"])).status).toBe(404);
    expect((await get(["workspaces", "missing"])).status).toBe(404);
    expect((await get(["workspaces", "demo", "issue", "NOPE-1"])).status).toBe(404);
    expect((await get(["admin", "unknown"])).status).toBe(404);
    expect((await get(["nope"])).status).toBe(404);
  });
});
