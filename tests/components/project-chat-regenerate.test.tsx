// @vitest-environment jsdom
// Uses the real AI SDK chat, so Regenerate is checked down to the request and the screen.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectChat } from "@/components/projects/project-chat";
import { ProjectChatProvider } from "@/components/projects/project-chat-provider";
import en from "@/messages/en.json";

const removeSpy = vi.fn();
const getSpy = vi.fn();
const CHAT = "11111111-1111-4111-8111-111111111111";
const REF = { kind: "ticket" as const, id: "33333333-3333-4333-8333-333333333333", label: "ENG-7", detail: "Login", path: "p/ENG/ENG-7" };

vi.mock("@/app/actions/project-chat", () => ({
  listChatsAction: async () => ({ ok: true, data: [{ id: CHAT, title: "Q", updatedAt: new Date() }] }),
  getChatAction: (input: unknown) => getSpy(input),
  deleteChatAction: vi.fn(),
  searchReferencesAction: vi.fn(),
  removeChatReferenceAction: (input: unknown) => removeSpy(input),
}));

const fetchSpy = vi.fn();
const sse = (chunks: unknown[]) =>
  new Response(`${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("")}data: [DONE]\n\n`, {
    headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" },
  });
const answer = (text: string) =>
  sse([
    { type: "start" },
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: text },
    { type: "text-end", id: "t" },
    { type: "finish", messageMetadata: { finishReason: "stop" } },
  ]);

function saved(messages: unknown[], references: unknown[] = []) {
  getSpy.mockResolvedValue({ ok: true, data: { id: CHAT, title: "Q", messages, references } });
}
const exchange = [
  { id: "m1", role: "user", content: "Status?", finishReason: null },
  { id: "a1", role: "assistant", content: "Old answer", finishReason: "stop" },
];

beforeEach(() => {
  vi.stubGlobal("fetch", fetchSpy);
  for (const spy of [fetchSpy, getSpy, removeSpy]) spy.mockReset();
  removeSpy.mockResolvedValue({ ok: true, data: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderChat = () =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ProjectChatProvider workspaceId="w1" workspaceSlug="demo" projectKey="ENG" projectId="p1" locale="en">
        <ProjectChat />
      </ProjectChatProvider>
    </NextIntlClientProvider>,
  );

describe("project chat: regenerate, errors and attachments", () => {
  it("asks the saved question again and replaces the answer", async () => {
    saved(exchange);
    fetchSpy.mockResolvedValue(answer("New answer"));
    renderChat();
    fireEvent.click(await screen.findByRole("button", { name: "Regenerate" }));

    expect(await screen.findByText("New answer")).toBeTruthy();
    expect(screen.queryByText("Old answer")).toBeNull();
    expect(JSON.parse(fetchSpy.mock.calls[0]?.[1].body).message).toEqual({ id: "m1", content: "Status?" });
  });

  it("keeps the old answer and shows the reason when regenerating fails, then retries", async () => {
    saved(exchange);
    fetchSpy.mockResolvedValueOnce(sse([{ type: "start" }, { type: "error", errorText: "The AI server is rate limiting requests." }]));
    renderChat();
    fireEvent.click(await screen.findByRole("button", { name: "Regenerate" }));

    expect(await screen.findByText("The AI server is rate limiting requests.")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("Old answer")).toBeTruthy());

    fetchSpy.mockResolvedValueOnce(answer("New answer"));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("New answer")).toBeTruthy();
    expect(screen.queryByText("Old answer")).toBeNull();
  });

  it("offers questions about the attachment, and saves a removal at once", async () => {
    saved([], [REF]);
    renderChat();
    for (const name of ["Summarize this", "What's blocking it?", "List the action items"]) {
      expect(await screen.findByRole("button", { name })).toBeTruthy();
    }

    fireEvent.click(screen.getByRole("button", { name: "Remove ENG-7" }));
    expect(removeSpy).toHaveBeenCalledWith({ ws: "demo", projectKey: "ENG", chatId: CHAT, reference: { kind: "ticket", id: REF.id } });
    expect(screen.queryByRole("button", { name: "Summarize this" })).toBeNull();
    expect(screen.getByRole("button", { name: "Who is overloaded?" })).toBeTruthy();
  });

  it("puts the chip back when the removal cannot be saved", async () => {
    saved([], [REF]);
    removeSpy.mockResolvedValue({ ok: false, error: { code: "internal" } });
    renderChat();
    fireEvent.click(await screen.findByRole("button", { name: "Remove ENG-7" }));

    expect(await screen.findByText("Couldn't remove the reference. Please try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove ENG-7" })).toBeTruthy();
  });

  it("edits the latest question in place, under the same message id", async () => {
    saved(exchange);
    fetchSpy.mockResolvedValue(answer("New answer"));
    renderChat();
    fireEvent.click(await screen.findByRole("button", { name: "Edit question" }));
    const field = screen.getByRole("textbox", { name: "Edit question" });
    fireEvent.change(field, { target: { value: "Status of login?" } });
    // Enter that confirms an IME conversion must not send.
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(fetchSpy).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: "Enter" });

    expect(await screen.findByText("New answer")).toBeTruthy();
    expect(screen.getByText("Status of login?")).toBeTruthy();
    expect(screen.queryByText("Status?")).toBeNull();
    expect(screen.queryByText("Old answer")).toBeNull();
    expect(JSON.parse(fetchSpy.mock.calls[0]?.[1].body).message).toEqual({ id: "m1", content: "Status of login?" });
  });

  it("sends nothing when the edit is cancelled or changes nothing", async () => {
    saved(exchange);
    renderChat();
    fireEvent.click(await screen.findByRole("button", { name: "Edit question" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Edit question" }), { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Edit question" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Edit question" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Edit question" }), { key: "Enter" });
    expect(screen.queryByRole("textbox", { name: "Edit question" })).toBeNull();
    expect(screen.getByText("Old answer")).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("keeps the edited question with Retry when the reply fails", async () => {
    saved(exchange);
    fetchSpy.mockResolvedValueOnce(sse([{ type: "start" }, { type: "error", errorText: "Model is busy." }]));
    fetchSpy.mockResolvedValueOnce(answer("Second try"));
    renderChat();
    fireEvent.click(await screen.findByRole("button", { name: "Edit question" }));
    const field = screen.getByRole("textbox", { name: "Edit question" });
    fireEvent.change(field, { target: { value: "Edited?" } });
    fireEvent.keyDown(field, { key: "Enter" });

    expect(await screen.findByText("Model is busy.")).toBeTruthy();
    expect(screen.queryByText("Old answer")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Second try")).toBeTruthy();
    expect(JSON.parse(fetchSpy.mock.calls[1]?.[1].body).message).toEqual({ id: "m1", content: "Edited?" });
  });
});
