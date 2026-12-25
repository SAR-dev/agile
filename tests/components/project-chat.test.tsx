// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectChat } from "@/components/projects/project-chat";
import { type ProjectChatMessage, ProjectChatProvider } from "@/components/projects/project-chat-provider";
import en from "@/messages/en.json";

const stopSpy = vi.fn();
const sendSpy = vi.fn();

vi.mock("@ai-sdk/react", () => {
  class MockChat {
    messages: ProjectChatMessage[];
    constructor(opts: { messages?: ProjectChatMessage[] }) {
      this.messages = opts.messages ?? [];
    }
    stop() {
      stopSpy();
    }
  }
  return {
    Chat: MockChat,
    useChat: ({ chat }: { chat: { messages: ProjectChatMessage[] } }) => {
      const [messages, setMessagesState] = React.useState<ProjectChatMessage[]>(chat.messages);
      const setMessages = React.useCallback(
        (next: ProjectChatMessage[]) => {
          chat.messages = next;
          setMessagesState(next);
        },
        [chat],
      );
      return {
        messages,
        sendMessage: (message: { text: string }) => sendSpy(message),
        status: "ready",
        stop: () => stopSpy(),
        regenerate: vi.fn(),
        error: null,
        setMessages,
      };
    },
  };
});

beforeEach(() => {
  window.localStorage.clear();
  stopSpy.mockClear();
  sendSpy.mockClear();
});

afterEach(() => {
  cleanup();
});

function Wrapper({ showChat }: { showChat: boolean }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <ProjectChatProvider workspaceId="w1" workspaceSlug="demo" projectKey="ENG" projectId="p1" userId="u1" locale="en">
        {showChat ? <ProjectChat sampleTicketKey="ENG-12" /> : <div>Other view</div>}
      </ProjectChatProvider>
    </NextIntlClientProvider>
  );
}

describe("ProjectChat & ProjectChatProvider", () => {
  it("hydrates user-scoped history, renders omission and incomplete notices, and clears storage", () => {
    const stored: ProjectChatMessage[] = [
      { id: "m1", role: "user", parts: [{ type: "text", text: "What is blocked?" }] },
      {
        id: "m2",
        role: "assistant",
        parts: [{ type: "text", text: "ENG-1 is blocked." }],
        metadata: { omitted: 4, finishReason: "length" },
      },
    ];
    window.localStorage.setItem("project-chat:v1:u1:p1", JSON.stringify(stored));
    window.localStorage.setItem("project-chat:v1:u1:p1:id", "33333333-3333-4333-8333-333333333333");
    const otherUser = [{ id: "x", role: "user", parts: [{ type: "text", text: "secret" }] }];
    window.localStorage.setItem("project-chat:v1:u2:p1", JSON.stringify(otherUser));

    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ProjectChatProvider workspaceId="w1" workspaceSlug="demo" projectKey="ENG" projectId="p1" userId="u1" locale="en">
          <ProjectChat sampleTicketKey="ENG-12" />
        </ProjectChatProvider>
      </NextIntlClientProvider>,
    );

    expect(screen.getByText("What is blocked?")).toBeTruthy();
    // Ticket keys in answers link to the ticket instead of dead text.
    expect(screen.getByRole("link", { name: "ENG-1" }).getAttribute("href")).toBe("/w/demo/tickets/ENG-1");
    expect(screen.queryByText("secret")).toBeNull();
    expect(screen.getByText("Showing a partial list (4 open tickets omitted).")).toBeTruthy();
    expect(screen.getByText("This answer may be incomplete.")).toBeTruthy();
    // Hydrating history must not overwrite storage with the initial empty state.
    expect(window.localStorage.getItem("project-chat:v1:u1:p1")).toContain("ENG-1 is blocked.");

    // Clearing is a two-step confirm, not one stray click away from losing the history.
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(window.localStorage.getItem("project-chat:v1:u1:p1")).toContain("ENG-1 is blocked.");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(window.localStorage.getItem("project-chat:v1:u1:p1")).toBeNull();
  });

  it("marks a reply incomplete when no finishReason was recorded (Stop or error)", () => {
    window.localStorage.setItem("project-chat:v1:u1:p1:id", "33333333-3333-4333-8333-333333333333");
    window.localStorage.setItem(
      "project-chat:v1:u1:p1",
      JSON.stringify([{ id: "m2", role: "assistant", parts: [{ type: "text", text: "Partial answer" }] }]),
    );
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ProjectChatProvider workspaceId="w1" workspaceSlug="demo" projectKey="ENG" projectId="p1" userId="u1" locale="en">
          <ProjectChat />
        </ProjectChatProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Partial answer")).toBeTruthy();
    expect(screen.getByText("This answer may be incomplete.")).toBeTruthy();
  });

  it("renders answer lists and bold ticket keys, and links other-project keys nowhere", () => {
    window.localStorage.setItem("project-chat:v1:u1:p1:id", "33333333-3333-4333-8333-333333333333");
    window.localStorage.setItem(
      "project-chat:v1:u1:p1",
      JSON.stringify([
        {
          id: "m1",
          role: "assistant",
          parts: [{ type: "text", text: "**ENG-2** is blocked\n- Waiting on API\n- Also OTHER-9" }],
          metadata: { finishReason: "stop" },
        },
      ]),
    );
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ProjectChatProvider workspaceId="w1" workspaceSlug="demo" projectKey="ENG" projectId="p1" userId="u1" locale="en">
          <ProjectChat />
        </ProjectChatProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("link", { name: "ENG-2" }).getAttribute("href")).toBe("/w/demo/tickets/ENG-2");
    expect(screen.getByText("Waiting on API")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "OTHER-9" })).toBeNull();
  });

  it("sends a suggestion on click, and does not submit on the Enter that confirms IME input", () => {
    render(<Wrapper showChat={true} />);
    fireEvent.click(screen.getByRole("button", { name: "Summarize ENG-12." }));
    expect(sendSpy).toHaveBeenCalledWith({ text: "Summarize ENG-12." });

    const box = screen.getByPlaceholderText("Ask about this project…") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "こんにちは" } });
    // keyCode 229 is the keydown a browser sends right after an IME conversion is confirmed.
    fireEvent.keyDown(box, { key: "Enter", keyCode: 229 });
    expect(sendSpy).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(sendSpy).toHaveBeenCalledWith({ text: "こんにちは" });
  });

  it("does not call stop() when ProjectChat unmounts, only when the provider unmounts", () => {
    const { rerender, unmount } = render(<Wrapper showChat={true} />);
    expect(screen.getByRole("button", { name: "Summarize ENG-12." })).toBeTruthy();

    rerender(<Wrapper showChat={false} />);
    expect(stopSpy).not.toHaveBeenCalled();

    unmount();
    expect(stopSpy).toHaveBeenCalledTimes(1);
  });
});
