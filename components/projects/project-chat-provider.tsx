"use client";

import { Chat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { DefaultChatTransport } from "ai";
import * as React from "react";

export type ProjectChatMessageMetadata = {
  omitted?: number;
  finishReason?: string;
};

export type ProjectChatMessage = UIMessage<ProjectChatMessageMetadata>;

const MAX_STORED_MESSAGES = 50;

function storageKeyFor(projectId: string, userId?: string): string {
  return userId ? `project-chat:v1:${userId}:${projectId}` : `project-chat:v1:${projectId}`;
}

function isValidMetadata(value: unknown): value is ProjectChatMessageMetadata {
  if (value === undefined) return true;
  if (typeof value !== "object" || value === null) return false;
  const record = value as { omitted?: unknown; finishReason?: unknown };
  if (record.omitted !== undefined && typeof record.omitted !== "number") return false;
  if (record.finishReason !== undefined && typeof record.finishReason !== "string") return false;
  return true;
}

function sanitizeMessages(raw: unknown): ProjectChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const clean: ProjectChatMessage[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const msg = item as { id?: unknown; role?: unknown; parts?: unknown; metadata?: unknown };
    if (typeof msg.id !== "string" || msg.id.length === 0) continue;
    if (msg.role !== "user" && msg.role !== "assistant") continue;
    if (!Array.isArray(msg.parts)) continue;
    const metadata = isValidMetadata(msg.metadata) ? msg.metadata : undefined;
    clean.push({
      id: msg.id,
      role: msg.role,
      parts: msg.parts as ProjectChatMessage["parts"],
      ...(metadata ? { metadata } : {}),
    });
  }
  return clean.slice(-MAX_STORED_MESSAGES);
}

function loadStoredMessages(storageKey: string): ProjectChatMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    return sanitizeMessages(JSON.parse(raw));
  } catch {
    return [];
  }
}

function saveStoredMessages(storageKey: string, messages: ProjectChatMessage[]): void {
  if (typeof window === "undefined") return;
  try {
    const sanitized = sanitizeMessages(messages);
    if (sanitized.length === 0) window.localStorage.removeItem(storageKey);
    else window.localStorage.setItem(storageKey, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function latestOmitted(messages: ProjectChatMessage[]): number | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const omitted = messages[i]?.metadata?.omitted;
    if (typeof omitted === "number") return omitted;
  }
  return null;
}

type ProjectChatContextValue = {
  chat: Chat<ProjectChatMessage>;
  workspaceId: string;
  workspaceSlug: string | null;
  projectKey: string;
  projectId: string;
  locale: "en" | "ja";
  finishReasons: Record<string, string>;
  omitted: number | null;
  finishedCount: number;
  hydrateOnce: (setMessages: (messages: ProjectChatMessage[]) => void) => void;
  persistMessages: (messages: ProjectChatMessage[]) => void;
  clearHistory: (setMessages: (messages: ProjectChatMessage[]) => void) => void;
};

const ProjectChatContext = React.createContext<ProjectChatContextValue | null>(null);

export function useProjectChat(): ProjectChatContextValue {
  const value = React.useContext(ProjectChatContext);
  if (!value) throw new Error("useProjectChat must be used within ProjectChatProvider");
  return value;
}

type ProjectChatProviderProps = {
  workspaceId: string;
  workspaceSlug?: string;
  projectKey: string;
  projectId: string;
  userId?: string;
  locale: "en" | "ja";
  children: React.ReactNode;
};

export function ProjectChatProvider({
  workspaceId,
  workspaceSlug,
  projectKey,
  projectId,
  userId,
  locale,
  children,
}: ProjectChatProviderProps) {
  const storageKey = storageKeyFor(projectId, userId);
  const hydratedRef = React.useRef(false);
  const [hydrated, setHydrated] = React.useState(false);
  const [finishReasons, setFinishReasons] = React.useState<Record<string, string>>({});
  const [omitted, setOmitted] = React.useState<number | null>(null);
  const [finishedCount, setFinishedCount] = React.useState(0);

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
            .filter((message) => message.content.length > 0 && (message.role === "user" || message.role === "assistant"));
          return {
            body: { projectId, workspaceId, locale, messages: last },
          };
        },
      }),
    [projectId, workspaceId, locale],
  );

  // Start empty on both SSR and initial client render to avoid hydration mismatches.
  const chat = React.useMemo(
    () =>
      new Chat<ProjectChatMessage>({
        messages: [],
        transport,
        onFinish: (event) => {
          const finishReason =
            typeof event.finishReason === "string" ? event.finishReason : event.isAbort ? "aborted" : event.isError ? "error" : undefined;
          const messageId = event.message.id;
          if (finishReason) {
            setFinishReasons((prev) => ({ ...prev, [messageId]: finishReason }));
          }
          const withMeta = chat.messages.map((message) => {
            if (message.id !== messageId || !finishReason) return message;
            return { ...message, metadata: { ...message.metadata, finishReason } };
          });
          setOmitted(latestOmitted(withMeta));
          hydratedRef.current = true;
          saveStoredMessages(storageKey, withMeta);
          setFinishedCount((count) => count + 1);
        },
      }),
    [transport, storageKey],
  );

  const hydrateOnce = React.useCallback(
    (setMessages: (messages: ProjectChatMessage[]) => void) => {
      if (hydratedRef.current) return;
      hydratedRef.current = true;
      setHydrated(true);
      if (chat.messages.length > 0) {
        setOmitted(latestOmitted(chat.messages));
        return;
      }
      const stored = loadStoredMessages(storageKey);
      if (stored.length === 0) return;
      const restoredReasons: Record<string, string> = {};
      for (const message of stored) {
        if (message.metadata?.finishReason) restoredReasons[message.id] = message.metadata.finishReason;
      }
      setFinishReasons((prev) => ({ ...restoredReasons, ...prev }));
      setOmitted(latestOmitted(stored));
      setMessages(stored);
    },
    [chat, storageKey],
  );

  // Wait for the hydration render so the initial empty state never wipes stored history.
  const persistMessages = React.useCallback(
    (messages: ProjectChatMessage[]) => {
      if (!hydrated || !hydratedRef.current) return;
      setOmitted(latestOmitted(messages));
      saveStoredMessages(storageKey, messages);
    },
    [hydrated, storageKey],
  );

  const clearHistory = React.useCallback(
    (setMessages: (messages: ProjectChatMessage[]) => void) => {
      chat.stop();
      setMessages([]);
      setFinishReasons({});
      setOmitted(null);
      hydratedRef.current = true;
      setHydrated(true);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.removeItem(storageKey);
        } catch {
          // Ignore storage errors.
        }
      }
    },
    [chat, storageKey],
  );

  // Stop any active reply only when leaving this project (provider unmounts).
  React.useEffect(() => {
    return () => {
      chat.stop();
    };
  }, [chat]);

  const value = React.useMemo(
    () => ({
      chat,
      workspaceId,
      workspaceSlug: workspaceSlug ?? null,
      projectKey,
      projectId,
      locale,
      finishReasons,
      omitted,
      finishedCount,
      hydrateOnce,
      persistMessages,
      clearHistory,
    }),
    [
      chat,
      workspaceId,
      workspaceSlug,
      projectKey,
      projectId,
      locale,
      finishReasons,
      omitted,
      finishedCount,
      hydrateOnce,
      persistMessages,
      clearHistory,
    ],
  );

  return <ProjectChatContext.Provider value={value}>{children}</ProjectChatContext.Provider>;
}
