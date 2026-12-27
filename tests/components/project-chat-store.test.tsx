// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectChatProvider, useProjectChat } from "@/components/projects/project-chat-provider";
import { ProjectChatStoreProvider } from "@/components/projects/project-chat-store";
import en from "@/messages/en.json";

vi.mock("@/app/actions/project-chat", () => ({
  listChatsAction: async () => ({ ok: true, data: [] }),
  listFoldersAction: async () => ({ ok: true, data: [] }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Probe() {
  const { chat, setDraft, getDraft } = useProjectChat();
  return (
    <div>
      <span data-testid="chat">{chat.id}</span>
      <span data-testid="draft">{getDraft(chat.id)}</span>
      <button type="button" onClick={() => void chat.sendMessage({ text: "Hi" })}>
        send
      </button>
      <button type="button" onClick={() => setDraft(chat.id, "half typed")}>
        type
      </button>
    </div>
  );
}

/** A workspace with one project on screen, or none, as on the wiki or home. */
function Workspace({ project }: { project: "ENG" | "OPS" | null }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <ProjectChatStoreProvider workspaceSlug="demo">
        {project ? (
          <ProjectChatProvider
            key={project}
            workspaceId="w1"
            workspaceSlug="demo"
            projectKey={project}
            projectId={`id-${project}`}
            locale="en"
          >
            <Probe />
          </ProjectChatProvider>
        ) : null}
      </ProjectChatStoreProvider>
    </NextIntlClientProvider>
  );
}

const text = (id: string) => screen.getByTestId(id).textContent;

describe("ProjectChatStoreProvider", () => {
  it("keeps each project's chat and draft while other pages are on screen", () => {
    const view = render(<Workspace project="ENG" />);
    const eng = text("chat");
    fireEvent.click(screen.getByRole("button", { name: "type" }));

    view.rerender(<Workspace project="OPS" />);
    expect(text("chat")).not.toBe(eng);
    expect(text("draft")).toBe("");

    view.rerender(<Workspace project={null} />);
    view.rerender(<Workspace project="ENG" />);
    expect(text("chat")).toBe(eng);
    // The probe reads the draft on render, as the composer does when it mounts.
    expect(text("draft")).toBe("half typed");
  });

  it("sends a kept chat with its own project after another was visited", async () => {
    const fetchSpy = vi.fn(async () => new Response("data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } }));
    vi.stubGlobal("fetch", fetchSpy);
    const view = render(<Workspace project="ENG" />);
    view.rerender(<Workspace project="OPS" />);
    view.rerender(<Workspace project="ENG" />);

    fireEvent.click(screen.getByRole("button", { name: "send" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledOnce());
    const [, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({ projectId: "id-ENG", workspaceId: "w1", locale: "en" });
  });
});
