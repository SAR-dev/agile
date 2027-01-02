// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectChat } from "@/components/projects/project-chat";
import { ProjectChatActions } from "@/components/projects/project-chat-actions";
import { type ProjectChatMessage, ProjectChatProvider } from "@/components/projects/project-chat-provider";
import { ProjectChatTitle } from "@/components/projects/project-chat-title";
import en from "@/messages/en.json";

const stopSpy = vi.fn();
const sendSpy = vi.fn();
const regenerateSpy = vi.fn();
const chatState = vi.hoisted(() => ({ status: "ready" as string, error: null as Error | null }));
const listSpy = vi.fn();
const getSpy = vi.fn();
const deleteSpy = vi.fn();
const renameSpy = vi.fn();
const pinSpy = vi.fn();
const foldersSpy = vi.fn();
const createFolderSpy = vi.fn();
const deleteFolderSpy = vi.fn();
const moveSpy = vi.fn();

vi.mock("@/app/actions/project-chat", () => ({
  listChatsAction: (input: unknown) => listSpy(input),
  getChatAction: (input: unknown) => getSpy(input),
  deleteChatAction: (input: unknown) => deleteSpy(input),
  renameChatAction: (input: unknown) => renameSpy(input),
  pinChatAction: (input: unknown) => pinSpy(input),
  listFoldersAction: (input: unknown) => foldersSpy(input),
  createFolderAction: (input: unknown) => createFolderSpy(input),
  deleteFolderAction: (input: unknown) => deleteFolderSpy(input),
  moveChatAction: (input: unknown) => moveSpy(input),
}));

vi.mock("@ai-sdk/react", () => {
  class MockChat {
    id: string;
    status = chatState.status;
    messages: ProjectChatMessage[];
    constructor(opts: { id: string; messages?: ProjectChatMessage[] }) {
      this.id = opts.id;
      this.messages = opts.messages ?? [];
    }
    stop() {
      stopSpy();
    }
  }
  return {
    Chat: MockChat,
    useChat: ({ chat }: { chat: MockChat }) => ({
      messages: chat.messages,
      sendMessage: (message: { text: string }) => sendSpy(message),
      status: chatState.status,
      stop: () => stopSpy(),
      regenerate: () => regenerateSpy(),
      error: chatState.error,
    }),
  };
});

const OLD = "11111111-1111-4111-8111-111111111111";
const NEW = "22222222-2222-4222-8222-222222222222";
type Saved = { id: string; role: "user" | "assistant"; content: string; finishReason: string | null };
let saved: Record<string, { title: string; messages: Saved[] }>;

const reply = (content: string, finishReason = "stop"): Saved => ({ id: `a-${content}`, role: "assistant", content, finishReason });
const question = (content: string): Saved => ({ id: `q-${content}`, role: "user", content, finishReason: null });

/** Newest first, like the server. */
function seed(chats: typeof saved) {
  saved = chats;
}

beforeEach(() => {
  window.localStorage.clear();
  chatState.status = "ready";
  chatState.error = null;
  regenerateSpy.mockClear();
  for (const spy of [
    stopSpy,
    sendSpy,
    listSpy,
    getSpy,
    deleteSpy,
    renameSpy,
    pinSpy,
    foldersSpy,
    createFolderSpy,
    deleteFolderSpy,
    moveSpy,
  ])
    spy.mockReset();
  seed({});
  foldersSpy.mockResolvedValue({ ok: true, data: [] });
  listSpy.mockImplementation(async () => ({
    ok: true,
    data: Object.entries(saved).map(([id, chat]) => ({
      id,
      title: chat.title,
      updatedAt: new Date("2026-12-25T00:00:00Z"),
      pinnedAt: null,
    })),
  }));
  getSpy.mockImplementation(async ({ chatId }: { chatId: string }) => ({ ok: true, data: { id: chatId, ...saved[chatId] } }));
  deleteSpy.mockImplementation(async ({ chatId }: { chatId: string }) => {
    delete saved[chatId];
    return { ok: true, data: null };
  });
});

afterEach(() => {
  cleanup();
});

function Wrapper({ showChat = true, sampleTicketKey = "ENG-12" }: { showChat?: boolean; sampleTicketKey?: string }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <ProjectChatProvider workspaceId="w1" workspaceSlug="demo" projectKey="ENG" projectId="p1" locale="en">
        <ProjectChatActions />
        {showChat ? (
          <>
            <ProjectChatTitle />
            <ProjectChat sampleTicketKey={sampleTicketKey} />
          </>
        ) : (
          <div>Other view</div>
        )}
      </ProjectChatProvider>
    </NextIntlClientProvider>
  );
}

const twoChats = () => ({
  [NEW]: { title: "Newest question", messages: [question("Newest question"), reply("Newest answer")] },
  [OLD]: { title: "Older question", messages: [question("Older question"), reply("Older answer", "aborted")] },
});

const openMenu = async () => fireEvent.keyDown(await screen.findByRole("button", { name: "More options" }), { key: "Enter" });
const chooseFromMenu = async (item: string) => {
  await openMenu();
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
};

async function chooseOption(title: string, item: string) {
  fireEvent.keyDown(await screen.findByRole("button", { name: `Options for chat: ${title}` }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
}

describe("ProjectChat & ProjectChatProvider", () => {
  it("loads the most recent saved chat and removes old browser history", async () => {
    seed(twoChats());
    window.localStorage.setItem("project-chat:v1:u1:p1", "[]");
    window.localStorage.setItem("unrelated", "keep");
    render(<Wrapper />);

    expect(await screen.findByText("Newest answer")).toBeTruthy();
    expect(screen.queryByText("Older answer")).toBeNull();
    expect(screen.queryByText("This answer may be incomplete.")).toBeNull();
    expect(window.localStorage.getItem("project-chat:v1:u1:p1")).toBeNull();
    expect(window.localStorage.getItem("unrelated")).toBe("keep");
  });

  it("starts a new chat and reopens an older one from history", async () => {
    seed(twoChats());
    render(<Wrapper />);
    await screen.findByText("Newest answer");

    await chooseFromMenu("New chat");
    expect(screen.getByText("Ask a question about this project to get started.")).toBeTruthy();
    expect(screen.queryByText("Newest answer")).toBeNull();

    await chooseFromMenu("History");
    fireEvent.click(await screen.findByRole("button", { name: /^Older question/ }));
    expect(await screen.findByText("Older answer")).toBeTruthy();
    expect(screen.getByText("This answer may be incomplete.")).toBeTruthy();
  });

  it("deletes a chat from history only after a confirmation", async () => {
    seed(twoChats());
    render(<Wrapper />);
    await screen.findByText("Newest answer");
    await chooseFromMenu("History");

    await chooseOption("Newest question", "Delete");
    expect(deleteSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByText("Newest question")).toBeNull());
    expect(deleteSpy).toHaveBeenCalledWith({ ws: "demo", projectKey: "ENG", chatId: NEW });

    // The chat on screen was deleted, so going back shows an empty one.
    fireEvent.click(screen.getByRole("button", { name: "Back to chat" }));
    expect(screen.getByText("Ask a question about this project to get started.")).toBeTruthy();
  });

  it("keeps the conversation when deleting it fails", async () => {
    seed(twoChats());
    deleteSpy.mockResolvedValue({ ok: false, error: { code: "internal", message: "x" } });
    render(<Wrapper />);
    await screen.findByText("Newest answer");

    const failed = vi.spyOn(toast, "error");
    fireEvent.keyDown(screen.getByRole("button", { name: "More options" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete chat" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await vi.waitFor(() => expect(failed).toHaveBeenCalledWith("Couldn't delete the chat. Please try again."));
    expect(screen.getByText("Newest answer")).toBeTruthy();
  });

  it("offers a retry when the chat cannot be loaded", async () => {
    seed(twoChats());
    listSpy.mockResolvedValueOnce({ ok: false, error: { code: "internal", message: "x" } });
    render(<Wrapper />);
    expect(await screen.findByText("Couldn't load the chat.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Newest answer")).toBeTruthy();
  });

  it("does not let a slow load replace a chat started meanwhile", async () => {
    seed(twoChats());
    const gate: { open?: () => void } = {};
    const wait = new Promise<void>((resolve) => {
      gate.open = resolve;
    });
    getSpy.mockImplementationOnce(async ({ chatId }: { chatId: string }) => {
      await wait;
      return { ok: true, data: { id: chatId, ...saved[chatId] } };
    });
    render(<Wrapper />);
    await waitFor(() => expect(getSpy).toHaveBeenCalled());
    await chooseFromMenu("New chat");
    await act(async () => gate.open?.());
    expect(screen.queryByText("Newest answer")).toBeNull();
    expect(screen.getByText("Ask a question about this project to get started.")).toBeTruthy();
  });

  it("renders answer lists and bold ticket keys, and links other-project keys nowhere", async () => {
    seed({ [NEW]: { title: "t", messages: [reply("**ENG-2** is blocked\n- Waiting on API\n- Also OTHER-9")] } });
    render(<Wrapper />);
    expect((await screen.findByRole("link", { name: "ENG-2" })).getAttribute("href")).toBe("/w/demo/tickets/ENG-2");
    expect(screen.getByText("Waiting on API")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "OTHER-9" })).toBeNull();
  });

  it("fills the box from a suggestion, and does not submit on the Enter that confirms IME input", async () => {
    render(<Wrapper />);
    fireEvent.click(await screen.findByRole("button", { name: "Summarize ENG-12." }));
    const box = screen.getByPlaceholderText("Ask about this project…") as HTMLTextAreaElement;
    expect(box.value).toBe("Summarize ENG-12.");
    expect(sendSpy).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: "こんにちは" } });
    // keyCode 229 is the keydown a browser sends right after an IME conversion is confirmed.
    fireEvent.keyDown(box, { key: "Enter", keyCode: 229 });
    expect(sendSpy).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(sendSpy).toHaveBeenCalledWith(expect.objectContaining({ text: "こんにちは" }));
  });

  it("shows Thinking and a working Stop button while a reply streams in", async () => {
    seed({ [NEW]: { title: "t", messages: [question("Working?"), reply("")] } });
    chatState.status = "streaming";
    render(<Wrapper />);
    expect(await screen.findByText("Thinking…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(stopSpy).toHaveBeenCalled();
  });

  it("shows the provider error with a working Retry", async () => {
    seed({ [NEW]: { title: "t", messages: [question("Q?"), reply("Answer")] } });
    chatState.error = new Error(JSON.stringify({ error: { message: "Boom happened" } }));
    render(<Wrapper />);
    expect(await screen.findByText("Boom happened")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(regenerateSpy).toHaveBeenCalledTimes(1);
  });

  it("offers scroll-to-bottom after scrolling up, and hides it once followed", async () => {
    seed({ [NEW]: { title: "t", messages: [question("Q?"), reply("Long answer")] } });
    const { container } = render(<Wrapper />);
    await screen.findByText("Long answer");

    const scroller = container.querySelector('[data-slot="project-chat-scroll"]') as HTMLElement;
    expect(scroller).toBeTruthy();
    Object.defineProperties(scroller, {
      scrollHeight: { value: 1200, configurable: true },
      clientHeight: { value: 200, configurable: true },
    });
    scroller.scrollTop = 0;
    fireEvent.scroll(scroller);
    fireEvent.click(await screen.findByRole("button", { name: "Scroll to bottom" }));
    expect(screen.queryByRole("button", { name: "Scroll to bottom" })).toBeNull();
  });

  it("shows the delete failure inside the history list itself", async () => {
    seed(twoChats());
    render(<Wrapper />);
    await screen.findByText("Newest answer");
    deleteSpy.mockResolvedValue({ ok: false, error: { code: "internal", message: "x" } });
    await chooseFromMenu("History");
    await chooseOption("Newest question", "Delete");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Couldn't delete the chat. Please try again.")).toBeTruthy();
    // Cancelling the confirm brings the row (and its title) back.
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Newest question")).toBeTruthy();
  });

  it("surfaces a history load failure there and recovers on Retry", async () => {
    seed(twoChats());
    render(<Wrapper />);
    await screen.findByText("Newest answer");
    listSpy.mockResolvedValueOnce({ ok: false, error: { code: "internal", message: "x" } });
    await chooseFromMenu("History");
    expect(await screen.findByText("Couldn't load your chats.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Newest question")).toBeTruthy();
  });

  it("shows the empty state in history when nothing is saved", async () => {
    render(<Wrapper />);
    await chooseFromMenu("History");
    expect(await screen.findByText("Your chats will show up here.")).toBeTruthy();
  });

  it("reopening the chat already on screen returns to it", async () => {
    seed(twoChats());
    render(<Wrapper />);
    await screen.findByText("Newest answer");
    await chooseFromMenu("History");
    fireEvent.click(await screen.findByRole("button", { name: /^Newest question/ }));
    expect(await screen.findByText("Newest answer")).toBeTruthy();
  });

  it("deleting another chat leaves the open conversation untouched", async () => {
    seed(twoChats());
    render(<Wrapper />);
    await screen.findByText("Newest answer");
    await chooseFromMenu("History");
    await chooseOption("Older question", "Delete");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByText("Older question")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Back to chat" }));
    expect(screen.getByText("Newest answer")).toBeTruthy();
  });

  it("disables deleting the streaming chat from history, but not another chat", async () => {
    seed(twoChats());
    chatState.status = "streaming";
    render(<Wrapper />);
    await screen.findByText("Newest answer");
    await chooseFromMenu("History");
    const deleteItem = async (title: string) => {
      fireEvent.keyDown(await screen.findByRole("button", { name: `Options for chat: ${title}` }), { key: "Enter" });
      return screen.findByRole("menuitem", { name: "Delete" });
    };
    const current = await deleteItem("Newest question");
    expect(current.getAttribute("aria-disabled")).toBe("true");
    fireEvent.keyDown(current, { key: "Escape" });
    expect((await deleteItem("Older question")).getAttribute("aria-disabled")).toBeNull();
  });

  it("surfaces a failed getChat for the most recent chat and recovers on Retry", async () => {
    seed(twoChats());
    getSpy.mockResolvedValueOnce({ ok: false, error: { code: "not_found", message: "x" } });
    render(<Wrapper />);
    expect(await screen.findByText("Couldn't load the chat.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Newest answer")).toBeTruthy();
  });

  it("does not reload the chat when the view remounts inside the same provider", async () => {
    seed(twoChats());
    const { rerender } = render(<Wrapper />);
    await screen.findByText("Newest answer");
    const calls = listSpy.mock.calls.length;
    rerender(<Wrapper showChat={false} />);
    rerender(<Wrapper />);
    expect(await screen.findByText("Newest answer")).toBeTruthy();
    expect(listSpy.mock.calls.length).toBe(calls);
  });

  it("does not call stop() when ProjectChat unmounts, only when the provider unmounts", async () => {
    const { rerender, unmount } = render(<Wrapper />);
    expect(await screen.findByRole("button", { name: "Summarize ENG-12." })).toBeTruthy();

    rerender(<Wrapper showChat={false} />);
    expect(stopSpy).not.toHaveBeenCalled();

    unmount();
    expect(stopSpy).toHaveBeenCalledTimes(1);
  });

  it("searches titles in history, and Escape clears the search", async () => {
    seed(twoChats());
    render(<Wrapper />);
    await screen.findByText("Newest answer");
    await chooseFromMenu("History");
    const search = (await screen.findByRole("searchbox", { name: "Search chats" })) as HTMLInputElement;

    fireEvent.change(search, { target: { value: "older" } });
    expect(screen.queryByText("Newest question")).toBeNull();
    expect(screen.getByText("Older question")).toBeTruthy();

    fireEvent.change(search, { target: { value: "nothing like it" } });
    expect(screen.getByText("No chats match.")).toBeTruthy();

    fireEvent.keyDown(search, { key: "Escape" });
    expect(search.value).toBe("");
    expect(screen.getByText("Newest question")).toBeTruthy();
  });

  it("keeps each chat's draft across History and chat switches", async () => {
    seed(twoChats());
    render(<Wrapper />);
    await screen.findByText("Newest answer");
    const box = () => screen.getByPlaceholderText("Ask about this project…") as HTMLTextAreaElement;
    fireEvent.change(box(), { target: { value: "half a question" } });

    await chooseFromMenu("History");
    fireEvent.click(await screen.findByRole("button", { name: /^Older question/ }));
    await screen.findByText("Older answer");
    expect(box().value).toBe("");

    await chooseFromMenu("History");
    fireEvent.click(await screen.findByRole("button", { name: /^Newest question/ }));
    await screen.findByText("Newest answer");
    expect(box().value).toBe("half a question");
  });

  it("copies the conversation as Markdown, and offers nothing for an empty chat", async () => {
    seed(twoChats());
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<Wrapper />);
    await screen.findByText("Newest answer");

    await openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Copy chat" }));
    expect(writeText).toHaveBeenCalledWith("# Newest question\n\n## You\n\nNewest question\n\n## AI chat\n\nNewest answer\n");

    await chooseFromMenu("New chat");
    await openMenu();
    expect((await screen.findByRole("menuitem", { name: "Copy chat" })).getAttribute("aria-disabled")).toBe("true");
  });

  it("renames from the title bar, and the IME Enter does not save", async () => {
    seed(twoChats());
    renameSpy.mockImplementation(async ({ title }: { title: string }) => ({ ok: true, data: title }));
    render(<Wrapper />);
    fireEvent.click(await screen.findByRole("button", { name: "Rename chat: Newest question" }));
    const field = screen.getByRole("textbox", { name: "Chat title" });
    fireEvent.change(field, { target: { value: "リリース" } });
    expect(fireEvent.keyDown(field, { key: "Enter", keyCode: 229 })).toBe(false);
    expect(renameSpy).not.toHaveBeenCalled();

    fireEvent.submit(field.closest("form") as HTMLFormElement);
    expect(await screen.findByRole("button", { name: "Rename chat: リリース" })).toBeTruthy();
    expect(renameSpy).toHaveBeenCalledWith({ ws: "demo", projectKey: "ENG", chatId: NEW, title: "リリース" });
  });

  it("cancels a rename from history with Escape", async () => {
    seed(twoChats());
    render(<Wrapper />);
    await screen.findByText("Newest answer");
    await chooseFromMenu("History");
    await chooseOption("Older question", "Rename");
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Chat title" }), { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Chat title" })).toBeNull();
    expect(renameSpy).not.toHaveBeenCalled();
  });

  it("pins from the row menu and shows why the server refused", async () => {
    seed(twoChats());
    pinSpy.mockResolvedValueOnce({ ok: false, error: { code: "validation", message: "You can pin up to 10 chats." } });
    render(<Wrapper />);
    await screen.findByText("Newest answer");
    await chooseFromMenu("History");
    await chooseOption("Older question", "Pin");
    expect(await screen.findByText("You can pin up to 10 chats.")).toBeTruthy();
    expect(pinSpy).toHaveBeenCalledWith({ ws: "demo", projectKey: "ENG", chatId: OLD, pinned: true });
  });

  it("lists pinned chats first and confirms before unpinning an old one", async () => {
    seed(twoChats());
    const old = new Date(Date.now() - 100 * 86_400_000);
    listSpy.mockResolvedValue({ ok: true, data: [{ id: OLD, title: "Older question", updatedAt: old, pinnedAt: old }] });
    pinSpy.mockResolvedValue({ ok: true, data: null });
    render(<Wrapper />);
    await screen.findByText("Older answer");
    await chooseFromMenu("History");
    expect(await screen.findByRole("heading", { name: "Pinned" })).toBeTruthy();
    await chooseOption("Older question", "Unpin");
    expect(pinSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Unpin" }));
    await waitFor(() => expect(pinSpy).toHaveBeenCalledWith({ ws: "demo", projectKey: "ENG", chatId: OLD, pinned: false }));
  });

  const FOLDER = "44444444-4444-4444-8444-444444444444";
  const listWithFolder = () => {
    foldersSpy.mockResolvedValue({ ok: true, data: [{ id: FOLDER, name: "Release", emoji: "🚀" }] });
    listSpy.mockResolvedValue({
      ok: true,
      data: [
        { id: NEW, title: "Newest question", updatedAt: new Date(), pinnedAt: null, folderId: null, emoji: null },
        { id: OLD, title: "Older question", updatedAt: new Date(), pinnedAt: null, folderId: FOLDER, emoji: "🔥" },
      ],
    });
  };
  const openHistory = async () => {
    render(<Wrapper />);
    await screen.findByText("Newest answer");
    await chooseFromMenu("History");
    await screen.findByRole("region", { name: "Release" });
  };

  it("closes a folder, remembers it, and opens it for a search match", async () => {
    seed(twoChats());
    listWithFolder();
    await openHistory();
    fireEvent.click(screen.getByRole("button", { name: /Release 1/ }));
    expect(screen.queryByText("Older question")).toBeNull();
    expect(window.localStorage.getItem("ai-chat-folders:closed:demo")).toBe(JSON.stringify([FOLDER]));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "older" } });
    expect(screen.getByText("Older question")).toBeTruthy();
  });

  it("moves a chat into a folder from its menu", async () => {
    seed(twoChats());
    listWithFolder();
    moveSpy.mockResolvedValue({ ok: true, data: null });
    await openHistory();
    fireEvent.keyDown(screen.getByRole("button", { name: "Options for chat: Newest question" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Release" }));
    await waitFor(() => expect(moveSpy).toHaveBeenCalledWith({ ws: "demo", projectKey: "ENG", chatId: NEW, folderId: FOLDER }));
  });

  it("creates a folder with an emoji", async () => {
    seed(twoChats());
    listWithFolder();
    createFolderSpy.mockResolvedValue({ ok: true, data: "x" });
    await openHistory();
    fireEvent.click(screen.getByRole("button", { name: "New folder" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Folder name" }), { target: { value: " Bugs " } });
    fireEvent.click(screen.getByRole("button", { name: "🎯" }));
    fireEvent.click(screen.getByRole("button", { name: "Save folder" }));
    await waitFor(() => expect(createFolderSpy).toHaveBeenCalledWith({ ws: "demo", projectKey: "ENG", name: "Bugs", emoji: "🎯" }));
  });

  it("deletes a folder only after a confirmation", async () => {
    seed(twoChats());
    listWithFolder();
    deleteFolderSpy.mockResolvedValue({ ok: true, data: null });
    await openHistory();
    fireEvent.keyDown(screen.getByRole("button", { name: "Options for folder: Release" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    expect(deleteFolderSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleteFolderSpy).toHaveBeenCalledWith({ ws: "demo", projectKey: "ENG", folderId: FOLDER }));
  });
});
