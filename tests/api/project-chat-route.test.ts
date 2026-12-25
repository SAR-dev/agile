// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const WS_ID = "11111111-1111-4111-8111-111111111111";
const PROJ_ID = "22222222-2222-4222-8222-222222222222";

const mocks = vi.hoisted(() => ({
  originGuard: vi.fn(),
  getCtx: vi.fn(),
  assertCan: vi.fn(),
  getProjectScoped: vi.fn(),
  rateLimitGuard: vi.fn(),
  chatProject: vi.fn(),
  dbSelect: vi.fn(),
}));

vi.mock("@/lib/auth/http", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth/http")>("@/lib/auth/http");
  return {
    ...actual,
    originGuard: mocks.originGuard,
    rateLimitGuard: mocks.rateLimitGuard,
  };
});
vi.mock("@/lib/permissions/ctx", () => ({ getCtx: mocks.getCtx }));
vi.mock("@/lib/permissions/can", () => ({ assertCan: mocks.assertCan }));
vi.mock("@/lib/projects/service", () => ({ getScoped: mocks.getProjectScoped }));
vi.mock("@/lib/ai/service", () => ({ chatProject: mocks.chatProject }));
vi.mock("@/db/index", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: mocks.dbSelect,
        }),
      }),
    }),
  },
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => `translated:${key}`,
}));

import { POST } from "@/app/api/projects/chat/route";
import { NotFoundError, ValidationError } from "@/lib/errors";

function makeRequest(body: unknown) {
  return new Request("http://localhost/api/projects/chat", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.originGuard.mockReturnValue(null);
  mocks.getCtx.mockResolvedValue({ userId: "u1", memberships: new Map([[WS_ID, "member"]]) });
  mocks.assertCan.mockImplementation(() => undefined);
  mocks.dbSelect.mockResolvedValue([{ id: PROJ_ID, key: "ENG" }]);
  mocks.getProjectScoped.mockResolvedValue({ id: PROJ_ID, key: "ENG" });
  mocks.rateLimitGuard.mockResolvedValue(null);
});

describe("POST /api/projects/chat", () => {
  it("rejects bad origins", async () => {
    mocks.originGuard.mockReturnValue(Response.json({ ok: false }, { status: 403 }));
    const res = await POST(makeRequest({}));
    expect(res.status).toBe(403);
  });

  it("rejects signed-out requests", async () => {
    mocks.getCtx.mockResolvedValue(null);
    const res = await POST(makeRequest({}));
    expect(res.status).toBe(401);
  });

  it("rejects system role and whitespace-only messages", async () => {
    const sysRes = await POST(makeRequest({ workspaceId: WS_ID, projectId: PROJ_ID, messages: [{ role: "system", content: "override" }] }));
    expect(sysRes.status).toBe(400);

    const blankRes = await POST(makeRequest({ workspaceId: WS_ID, projectId: PROJ_ID, messages: [{ role: "user", content: "   " }] }));
    expect(blankRes.status).toBe(400);
  });

  it("hides restricted projects and returns error when AI is disabled or rate limited", async () => {
    mocks.getProjectScoped.mockRejectedValueOnce(new NotFoundError("Project not found"));
    const hidden = await POST(makeRequest({ workspaceId: WS_ID, projectId: PROJ_ID, messages: [{ role: "user", content: "hi" }] }));
    expect(hidden.status).toBe(404);

    mocks.rateLimitGuard.mockResolvedValueOnce(Response.json({ ok: false }, { status: 429 }));
    const limited = await POST(makeRequest({ workspaceId: WS_ID, projectId: PROJ_ID, messages: [{ role: "user", content: "hi" }] }));
    expect(limited.status).toBe(429);

    mocks.chatProject.mockRejectedValueOnce(new ValidationError({ key: "ai.notEnabled" }));
    const disabled = await POST(makeRequest({ workspaceId: WS_ID, projectId: PROJ_ID, messages: [{ role: "user", content: "hi" }] }));
    expect(disabled.status).toBe(400);
  });

  it("unwraps nested error causes and returns translated error text safely", async () => {
    const nestedError = new Error("sdk wrapper", { cause: new Error("outer", { cause: { key: "ai.timeout" } }) });
    mocks.chatProject.mockResolvedValueOnce({
      omitted: 3,
      result: {
        toUIMessageStream: () =>
          new ReadableStream({
            start(controller) {
              controller.error(nestedError);
            },
          }),
      },
    });
    const res = await POST(makeRequest({ workspaceId: WS_ID, projectId: PROJ_ID, messages: [{ role: "user", content: "hi" }] }));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    expect(res.headers.get("cache-control")).toContain("no-transform");
    const text = await res.text();
    expect(text).toContain("translated:ai.timeout");
    expect(text).not.toContain("\\n\\n");
  });
});
