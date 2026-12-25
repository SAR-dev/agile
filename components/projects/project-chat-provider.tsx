"use client";

import { Chat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { DefaultChatTransport } from "ai";
import * as React from "react";

type ProjectChatContextValue = {
  chat: Chat<UIMessage>;
  onFinishRef: React.MutableRefObject<((event: { message: UIMessage; finishReason?: string }) => void) | null>;
  workspaceId: string;
  projectKey: string;
  projectId: string;
  locale: "en" | "ja";
};

const ProjectChatContext = React.createContext<ProjectChatContextValue | null>(null);

export function useProjectChat(): ProjectChatContextValue {
  const value = React.useContext(ProjectChatContext);
  if (!value) throw new Error("useProjectChat must be used within ProjectChatProvider");
  return value;
}

type ProjectChatProviderProps = {
  workspaceId: string;
  projectKey: string;
  projectId: string;
  locale: "en" | "ja";
  children: React.ReactNode;
};

export function ProjectChatProvider({ workspaceId, projectKey, projectId, locale, children }: ProjectChatProviderProps) {
  const transport = React.useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/projects/chat",
        prepareSendMessagesRequest: ({ messages }) => {
          const last = messages
            .slice(-10)
            .map((message) => ({
              role: message.role,
              content: (message.parts ?? [])
                .map((part) => (part.type === "text" ? part.text : ""))
                .join("")
                .trim(),
            }))
            .filter((message) => message.content.length > 0);
          return {
            body: { projectId, workspaceId, locale, messages: last },
          };
        },
      }),
    [projectId, workspaceId, locale],
  );

  const onFinishRef = React.useRef<((event: { message: UIMessage; finishReason?: string }) => void) | null>(null);
  const chat = React.useMemo(
    () =>
      new Chat<UIMessage>({
        transport,
        onFinish: (event) => {
          onFinishRef.current?.(event as { message: UIMessage; finishReason?: string });
        },
      }),
    [transport],
  );

  React.useEffect(() => {
    return () => {
      chat.stop();
    };
  }, [chat]);

  const value = React.useMemo(
    () => ({ chat, onFinishRef, workspaceId, projectKey, projectId, locale }),
    [chat, onFinishRef, workspaceId, projectKey, projectId, locale],
  );

  return <ProjectChatContext.Provider value={value}>{children}</ProjectChatContext.Provider>;
}
