// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectChatProvider, useProjectChat } from "@/components/projects/project-chat-provider";
import en from "@/messages/en.json";

const listSpy = vi.fn();
const getSpy = vi.fn();
const deleteSpy = vi.fn();

vi.mock("@/app/actions/project-chat", () => ({
  listChatsAction: (input: unknown) => listSpy(input),
  listFoldersAction: async () => ({ ok: true, data: [] }),
  getChatAction: (input: unknown) => getSpy(input),
  deleteChatAction: (input: unknown) => deleteSpy(input),
}));

const CHAT_ID = "22222222-2222-4222-8222-222222222222";
const summary = { id: CHAT_ID, title: "Kept chat", updatedAt: new Date("2026-12-25T00:00:00Z") };

function Probe() {
  const { chat, finishedCount, history, showHistory } = useProjectChat();
  return (
    <div>
      <button
        type="button"
        onClick={() =>
          void chat.sendMessage({
            parts: [{ type: "step-start" }, { type: "text", text: "  Hello there  " }],
          } as never)
        }
      >
        send
      </button>
      <button type="button" onClick={() => showHistory()}>
        load history
      </button>
      <span data-testid="finished">{finishedCount}</span>
      <span data-testid="history-state">{`${history.status}:${history.chats.map((c) => c.title).join(",")}`}</span>
    </div>
  );
}

function renderProvider() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ProjectChatProvider workspaceId="w1" workspaceSlug="demo" projectKey="ENG" projectId="p1" locale="en">
        <Probe />
      </ProjectChatProvider>
    </NextIntlClientProvider>,
  );
}

const SSE_BODY = [
  'data: {"type":"start","messageId":"m1"}\n\n',
  'data: {"type":"text-start","id":"t1"}\n\n',
  'data: {"type":"text-delta","id":"t1","delta":"Mock answer"}\n\n',
  'data: {"type":"text-end","id":"t1"}\n\n',
  'data: {"type":"finish-step","finishReason":"stop"}\n\n',
  'data: {"type":"finish","finishReason":"stop"}\n\n',
].join("");

beforeEach(() => {
  listSpy.mockReset().mockResolvedValue({ ok: true, data: [] });
  getSpy.mockReset().mockResolvedValue({ ok: true, data: null });
  deleteSpy.mockReset().mockResolvedValue({ ok: true, data: null });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ProjectChatProvider (real Chat)", () => {
  it("sends only the latest question with its chat id, and counts the finish", async () => {
    const fetchSpy = vi.fn(async () => new Response(SSE_BODY, { headers: { "content-type": "text/event-stream" } }));
    vi.stubGlobal("fetch", fetchSpy);
    renderProvider();

    fireEvent.click(screen.getByRole("button", { name: "send" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId("finished").textContent).toBe("1"));

    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/projects/chat");
    const body = JSON.parse(String(init.body)) as {
      projectId: string;
      workspaceId: string;
      locale: string;
      chatId: string;
      message: { id?: string; content: string };
    };
    expect(body.projectId).toBe("p1");
    expect(body.workspaceId).toBe("w1");
    expect(body.locale).toBe("en");
    expect(body.chatId).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.message.content).toBe("Hello there");
    expect(body.message.id).toBeTruthy();
  });

  it("ignores a slow history response superseded by a newer one", async () => {
    const gate: { open?: () => void } = {};
    const wait = new Promise<void>((resolve) => {
      gate.open = resolve;
    });
    listSpy
      .mockImplementationOnce(async () => {
        await wait;
        return { ok: true, data: [{ ...summary, id: "old", title: "Stale chat" }] };
      })
      .mockResolvedValueOnce({ ok: true, data: [summary] });
    renderProvider();

    fireEvent.click(screen.getByRole("button", { name: "load history" }));
    fireEvent.click(screen.getByRole("button", { name: "load history" }));
    await waitFor(() => expect(screen.getByTestId("history-state").textContent).toBe("ready:Kept chat"));

    gate.open?.();
    await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("history-state").textContent).toBe("ready:Kept chat");
  });

  it("marks history as error when the list call fails or rejects", async () => {
    renderProvider();

    listSpy.mockResolvedValueOnce({ ok: false, error: { code: "internal", message: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "load history" }));
    await waitFor(() => expect(screen.getByTestId("history-state").textContent).toBe("error:"));

    listSpy.mockRejectedValueOnce(new Error("network down"));
    fireEvent.click(screen.getByRole("button", { name: "load history" }));
    await waitFor(() => expect(screen.getByTestId("history-state").textContent).toBe("error:"));
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it("throws when the hook is used outside the provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect(() => render(<Probe />)).toThrow("must be used within ProjectChatProvider");
    } finally {
      spy.mockRestore();
    }
  });
});
