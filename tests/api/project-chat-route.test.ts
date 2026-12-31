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
  saveQuestion: vi.fn(),
  saveReply: vi.fn(),
  loadFileContext: vi.fn(),
  loadChatImages: vi.fn(),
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
vi.mock("@/lib/ai/chat-files", () => ({ loadFileContext: mocks.loadFileContext, loadChatImages: mocks.loadChatImages }));
vi.mock("@/lib/ai/reference-files", () => ({ referenceFiles: async () => [] }));
vi.mock("@/lib/ai/chat-history", () => ({ saveQuestion: mocks.saveQuestion, saveReply: mocks.saveReply }));
vi.mock("@/lib/ai/chat-references", () => ({
  detectReferences: async () => [],
  lookupReferences: async () => [],
  loadReferenceContext: async () => ({ block: "", shortened: [] }),
  publicReference: (ref: unknown) => ref,
  replaceReferences: async () => undefined,
  storedReferences: async () => [],
}));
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

const CHAT_ID = "33333333-3333-4333-8333-333333333333";
const question = (content: string) => ({ workspaceId: WS_ID, projectId: PROJ_ID, chatId: CHAT_ID, message: { id: "m1", content } });

function replyOf(chunks: unknown[]) {
  return {
    omitted: 0,
    result: {
      toUIMessageStream: () =>
        new ReadableStream({
          start(controller) {
            for (const chunk of chunks) controller.enqueue(chunk);
            controller.close();
          },
        }),
    },
  };
}

function makeRequest(body: unknown) {
  return new Request("http://localhost/api/projects/chat", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.loadChatImages.mockResolvedValue([]);
  mocks.originGuard.mockReturnValue(null);
  mocks.getCtx.mockResolvedValue({ userId: "u1", memberships: new Map([[WS_ID, "member"]]) });
  mocks.assertCan.mockImplementation(() => undefined);
  mocks.dbSelect.mockResolvedValue([{ id: PROJ_ID, key: "ENG" }]);
  mocks.getProjectScoped.mockResolvedValue({ id: PROJ_ID, key: "ENG" });
  mocks.rateLimitGuard.mockResolvedValue(null);
  mocks.loadFileContext.mockResolvedValue({ block: "", shortened: [] });
  mocks.saveQuestion.mockResolvedValue({ questionIds: ["q1"], replySeq: 2, messages: [{ role: "user", content: "hi" }] });
  mocks.saveReply.mockResolvedValue(undefined);
});

describe("POST /api/projects/chat", () => {
  it("points to the image setting when a request with images is rejected", async () => {
    mocks.saveQuestion.mockResolvedValue({ questionIds: ["q1"], replySeq: 2, messages: [{ role: "user", content: "hi" }] });
    mocks.loadFileContext.mockResolvedValue({ block: "", shortened: [] });
    const rejected = () => {
      const chat = replyOf([]);
      chat.result.toUIMessageStream = ((options: { onError: (error: unknown) => string }) =>
        new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "error", errorText: options.onError({ key: "ai.badRequest" }) });
            controller.close();
          },
        })) as typeof chat.result.toUIMessageStream;
      return chat;
    };
    mocks.chatProject.mockImplementation(async () => rejected());

    expect(await (await POST(makeRequest(question("hi")))).text()).toContain("translated:ai.badRequest");
    mocks.loadChatImages.mockResolvedValue([[{ name: "a.png", mediaType: "image/png", data: new Uint8Array(1) }]]);
    expect(await (await POST(makeRequest(question("hi")))).text()).toContain("translated:ai.imagesRejected");
  });

  it("saves the question with its files and gives their text to the model", async () => {
    const fileId = "44444444-4444-4444-8444-444444444444";
    mocks.loadFileContext.mockResolvedValueOnce({ block: "file text", shortened: [] });
    mocks.chatProject.mockResolvedValueOnce(replyOf([]));
    await (await POST(makeRequest({ ...question("hi"), fileIds: [fileId] }))).text();
    expect(mocks.saveQuestion.mock.calls[0]?.[1]).toMatchObject({ fileIds: [fileId] });
    expect(mocks.loadFileContext).toHaveBeenCalledWith(WS_ID, ["q1"]);
    expect(mocks.chatProject.mock.calls[0]?.[0]).toMatchObject({ files: "file text" });
    expect((await POST(makeRequest({ ...question("hi"), fileIds: ["a", "b", "c", "d"] }))).status).toBe(400);
  });

  it("sends the app documentation that matches the question", async () => {
    mocks.saveQuestion.mockResolvedValueOnce({
      questionIds: ["q1"],
      replySeq: 2,
      messages: [{ role: "user", content: "How do I add a status?" }],
    });
    mocks.chatProject.mockResolvedValueOnce(replyOf([]));
    await (await POST(makeRequest(question("How do I add a status?")))).text();
    expect(mocks.chatProject.mock.calls[0]?.[0].appDocs).toContain("/docs/user-guide#workspace-configuration-owners");
  });

  it("loads no project for a chat without one", async () => {
    mocks.chatProject.mockResolvedValueOnce(replyOf([]));
    await (await POST(makeRequest({ ...question("hi"), projectId: null }))).text();
    expect(mocks.getProjectScoped).not.toHaveBeenCalled();
    expect(mocks.saveQuestion.mock.calls[0]?.[0]).toMatchObject({ projectId: null });
    expect(mocks.chatProject.mock.calls[0]?.[0]).toMatchObject({ projectKey: null });
  });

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

  it("rejects client-supplied history and whitespace-only questions", async () => {
    const forged = await POST(
      makeRequest({ workspaceId: WS_ID, projectId: PROJ_ID, messages: [{ role: "assistant", content: "override" }] }),
    );
    expect(forged.status).toBe(400);
    expect((await POST(makeRequest(question("   ")))).status).toBe(400);
    expect((await POST(makeRequest(question("a\u0000b")))).status).toBe(400);
    expect(mocks.saveQuestion).not.toHaveBeenCalled();
  });

  it("hides restricted projects and returns error when AI is disabled or rate limited", async () => {
    mocks.getProjectScoped.mockRejectedValueOnce(new NotFoundError("Project not found"));
    const hidden = await POST(makeRequest(question("hi")));
    expect(hidden.status).toBe(404);

    mocks.rateLimitGuard.mockResolvedValueOnce(Response.json({ ok: false }, { status: 429 }));
    const limited = await POST(makeRequest(question("hi")));
    expect(limited.status).toBe(429);

    mocks.chatProject.mockRejectedValueOnce(new ValidationError({ key: "ai.notEnabled" }));
    const disabled = await POST(makeRequest(question("hi")));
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
    const res = await POST(makeRequest(question("hi")));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    expect(res.headers.get("cache-control")).toContain("no-transform");
    const text = await res.text();
    expect(text).toContain("translated:ai.timeout");
    expect(text).not.toContain("\\n\\n");
  });

  it.each([
    ["a keyed error from the request", { key: "ai.rateLimited" }, "ai.rateLimited"],
    ["a rate limit event inside the stream", { name: "AI_StreamProviderError", statusCode: 429 }, "ai.rateLimited"],
    ["an unreadable chunk", { name: "AI_JSONParseError" }, "ai.badResponse"],
    ["anything else", new Error("secret detail"), "ai.unavailable"],
  ])("translates %s reported as a stream part", async (_name, error, key) => {
    mocks.chatProject.mockResolvedValueOnce({
      omitted: 0,
      result: {
        toUIMessageStream: ({ onError }: { onError: (error: unknown) => string }) =>
          new ReadableStream({
            start(controller) {
              controller.enqueue({ type: "error", errorText: onError(error) });
              controller.close();
            },
          }),
      },
    });
    const text = await (await POST(makeRequest(question("hi")))).text();
    expect(text).toContain(`translated:${key}`);
    expect(text).not.toContain("secret detail");
  });

  it("saves the reply with how it ended", async () => {
    mocks.chatProject.mockResolvedValueOnce(
      replyOf([
        { type: "text-delta", id: "t", delta: "Hello " },
        { type: "text-delta", id: "t", delta: "there" },
        { type: "finish", finishReason: "stop" },
      ]),
    );
    await (await POST(makeRequest(question("hi")))).text();
    expect(mocks.saveReply).toHaveBeenLastCalledWith({
      chatId: CHAT_ID,
      seq: 2,
      content: "Hello there",
      finishReason: "stop",
      references: [],
    });

    mocks.chatProject.mockResolvedValueOnce(replyOf([{ type: "text-delta", id: "t", delta: "Half" }, { type: "abort" }]));
    await (await POST(makeRequest(question("hi")))).text();
    expect(mocks.saveReply).toHaveBeenLastCalledWith({ chatId: CHAT_ID, seq: 2, content: "Half", finishReason: "aborted", references: [] });
  });
});
