// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectChat } from "@/components/projects/project-chat";
import { type ProjectChatMessage, ProjectChatProvider } from "@/components/projects/project-chat-provider";
import en from "@/messages/en.json";

const stopSpy = vi.fn();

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
        sendMessage: vi.fn(),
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
});

afterEach(() => {
  cleanup();
});

function Wrapper({ showChat }: { showChat: boolean }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <ProjectChatProvider workspaceId="w1" projectKey="ENG" projectId="p1" userId="u1" locale="en">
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
    const otherUser = [{ id: "x", role: "user", parts: [{ type: "text", text: "secret" }] }];
    window.localStorage.setItem("project-chat:v1:u2:p1", JSON.stringify(otherUser));

    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ProjectChatProvider workspaceId="w1" projectKey="ENG" projectId="p1" userId="u1" locale="en">
          <ProjectChat sampleTicketKey="ENG-12" />
        </ProjectChatProvider>
      </NextIntlClientProvider>,
    );

    expect(screen.getByText("What is blocked?")).toBeTruthy();
    expect(screen.getByText("ENG-1 is blocked.")).toBeTruthy();
    expect(screen.queryByText("secret")).toBeNull();
    expect(screen.getByText("Showing a partial list (4 open tickets omitted).")).toBeTruthy();
    expect(screen.getByText("This answer may be incomplete.")).toBeTruthy();
    // Hydrating history must not overwrite storage with the initial empty state.
    expect(window.localStorage.getItem("project-chat:v1:u1:p1")).toContain("ENG-1 is blocked.");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(window.localStorage.getItem("project-chat:v1:u1:p1")).toBeNull();
  });

  it("marks a reply incomplete when no finishReason was recorded (Stop or error)", () => {
    window.localStorage.setItem(
      "project-chat:v1:u1:p1",
      JSON.stringify([{ id: "m2", role: "assistant", parts: [{ type: "text", text: "Partial answer" }] }]),
    );
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ProjectChatProvider workspaceId="w1" projectKey="ENG" projectId="p1" userId="u1" locale="en">
          <ProjectChat />
        </ProjectChatProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Partial answer")).toBeTruthy();
    expect(screen.getByText("This answer may be incomplete.")).toBeTruthy();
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
