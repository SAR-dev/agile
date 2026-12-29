// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectChatLayout } from "@/components/projects/project-chat-layout";
import { ProjectChatPanel } from "@/components/projects/project-chat-panel";
import { type ProjectChatMessage, useProjectChat } from "@/components/projects/project-chat-provider";
import { WorkspaceShell } from "@/components/shell/workspace-shell";
import en from "@/messages/en.json";

const sendSpy = vi.fn();
const stopSpy = vi.fn();
const sampleSpy = vi.fn(async (_input: unknown) => ({ ok: true, data: "ENG-12" }));

const pathState = vi.hoisted(() => ({ pathname: "/w/demo/p/ENG/board" }));

vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  usePathname: () => pathState.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/app/actions/notifications", () => ({
  notificationBellAction: vi.fn().mockResolvedValue({ ok: true, data: { unreadCount: 0, items: [], href: "/w/demo/notifications" } }),
  notificationCountsAction: vi.fn().mockResolvedValue({ ok: true, data: { unread: 0, mentions: 0, snoozed: 0 } }),
}));
vi.mock("@/app/actions/project-nav", () => ({
  homeNavAction: vi.fn().mockResolvedValue({ ok: true, data: {} }),
  projectNavAction: vi
    .fn()
    .mockResolvedValue({ ok: true, data: { canManageProject: false, triageEnabled: false, triageCount: 0, spaces: [] } }),
  starredNavAction: vi.fn().mockResolvedValue({ ok: true, data: { items: [], projects: [], icons: [], names: {} } }),
}));
vi.mock("@/app/actions/project-chat", () => ({
  listChatsAction: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  listFoldersAction: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  getChatAction: vi.fn().mockResolvedValue({ ok: true, data: null }),
  deleteChatAction: vi.fn().mockResolvedValue({ ok: true, data: null }),
  chatSampleTicketAction: (input: unknown) => sampleSpy(input),
  chatWorkspaceAction: vi.fn().mockResolvedValue({
    ok: true,
    data: {
      workspaceId: "w1",
      projects: [{ id: "p1", key: "ENG", name: "Engineering", archived: false }],
      pdfUploads: false,
      imageUploads: false,
    },
  }),
  listWorkspaceChatsAction: vi.fn().mockResolvedValue({
    ok: true,
    data: [
      {
        id: "c9",
        title: "Old question",
        updatedAt: new Date("2026-01-01T00:00:00Z"),
        pinnedAt: null,
        folderId: null,
        emoji: null,
        projectKey: null,
        label: null,
      },
    ],
  }),
}));
vi.mock("@ai-sdk/react", () => {
  class MockChat {
    id: string;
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
      status: "ready",
      stop: () => stopSpy(),
      regenerate: vi.fn(),
      error: null,
    }),
  };
});

const workspace = { id: "w1", slug: "demo", name: "Demo", initials: "D", iconKey: null } as any;
const user = { id: "u1", name: "Alice" };

function renderShell() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <WorkspaceShell workspace={workspace} user={user}>
        <ProjectChatLayout workspaceId="w1" workspaceSlug="demo" projectKey="ENG" projectId="p1" locale="en">
          <ProjectChatPanel workspaceSlug="demo" projectKey="ENG" />
          <div>page body</div>
        </ProjectChatLayout>
      </WorkspaceShell>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  pathState.pathname = "/w/demo/p/ENG/board";
  sampleSpy.mockClear();
  sendSpy.mockClear();
});

afterEach(() => {
  cleanup();
});

describe("ProjectChatPanel in the shell top bar", () => {
  it("opens the panel, fetches the sample ticket prompt, and offers the full screen view", async () => {
    renderShell();
    fireEvent.click(await screen.findByRole("button", { name: "Ask AI" }));

    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(sampleSpy).toHaveBeenCalledWith({ ws: "demo", projectKey: "ENG" });
    expect(await screen.findByRole("button", { name: "Summarize ENG-12." })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("button", { name: "More options" }), { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Open full page" })).toBeTruthy();
  });

  it("does not render the trigger on the full chat page itself", async () => {
    pathState.pathname = "/w/demo/chat";
    renderShell();
    expect(await screen.findByText("page body")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ask AI" })).toBeNull();
  });
});

describe("a project's own assistant name", () => {
  it("is written on the top bar button and titles the chat", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <WorkspaceShell workspace={workspace} user={user}>
          <ProjectChatLayout workspaceId="w1" workspaceSlug="demo" projectKey="ENG" projectId="p1" locale="en" assistantName="Nekochat">
            <ProjectChatPanel workspaceSlug="demo" projectKey="ENG" />
          </ProjectChatLayout>
        </WorkspaceShell>
      </NextIntlClientProvider>,
    );
    const button = await screen.findByRole("button", { name: "Ask Nekochat" });
    expect(button.textContent).toBe("Ask Nekochat");
    fireEvent.click(button);
    expect(await screen.findByRole("heading", { name: "Nekochat" })).toBeTruthy();
  });
});

describe("ProjectChatPanel docked on a wide screen", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens a right sidebar, collapses the left one, and closes again", async () => {
    const view = renderShell();
    const askAi = await screen.findByRole("button", { name: "Ask AI" });
    fireEvent.click(askAi);

    expect(await screen.findByRole("complementary", { name: "AI chat" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(view.container.querySelector("[data-collapsed]")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Close chat" }));
    expect(screen.queryByRole("complementary", { name: "AI chat" })).toBeNull();
    expect(view.container.querySelector("[data-collapsed]")).toBeNull();
  });

  it("opens full screen with history beside it, and returns to the docked chat", async () => {
    renderShell();
    fireEvent.click(await screen.findByRole("button", { name: "Ask AI" }));
    fireEvent.keyDown(await screen.findByRole("button", { name: "More options" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Open full page" }));

    expect(await screen.findByRole("region", { name: "AI chat" })).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: "AI chat" })).toBeNull();
    expect(screen.getByRole("heading", { name: "History" })).toBeTruthy();
    // The project on screen is picked, and history covers the whole workspace.
    expect(screen.getByRole("combobox", { name: "Project" }).textContent).toContain("ENG Engineering");
    expect(await screen.findByText("No project")).toBeTruthy();
    // Opening a chat of no project moves the picker there.
    fireEvent.click(screen.getByRole("button", { name: /^Old question/ }));
    expect(await screen.findByRole("region", { name: "AI chat" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Project" }).textContent).toContain("No project");
    // The page is hidden, not removed.
    expect(screen.getByText("page body").closest("main")?.classList.contains("hidden")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByRole("region", { name: "AI chat" })).toBeNull();
    expect(screen.getByRole("complementary", { name: "AI chat" })).toBeTruthy();
  });
});

function Probe() {
  const { workspaceSlug, projectKey, locale } = useProjectChat();
  return <div>{`${workspaceSlug}:${projectKey}:${locale}`}</div>;
}

describe("ProjectChatLayout", () => {
  it("provides the scoped chat context to its children", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ProjectChatLayout workspaceId="w1" workspaceSlug="demo" projectKey="ENG" projectId="p1" locale="en">
          <Probe />
        </ProjectChatLayout>
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("demo:ENG:en")).toBeTruthy();
  });
});
