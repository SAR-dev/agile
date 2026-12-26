"use client";

import { Chat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { DefaultChatTransport } from "ai";
import * as React from "react";
import { deleteChatAction, getChatAction, listChatsAction, removeChatReferenceAction } from "@/app/actions/project-chat";
import { type ChatReference, MAX_REFERENCES, type ReferenceId } from "@/lib/ai/reference-types";

export type ProjectChatMessageMetadata = {
  omitted?: number;
  finishReason?: string;
  references?: ChatReference[];
  /** Picked up from the question's text, so they become chips. */
  added?: ChatReference[];
  missing?: ReferenceId[];
  shortened?: string[];
};

export type ProjectChatMessage = UIMessage<ProjectChatMessageMetadata>;

export type ProjectChatSummary = { id: string; title: string; updatedAt: Date };

type LoadState = "loading" | "ready" | "error";

export type ProjectChatHistoryState = { status: LoadState; chats: ProjectChatSummary[] };

/** `crypto.randomUUID` needs HTTPS; self-hosted installs may be on plain HTTP. */
function newChatId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Chats used to live in the browser. Those copies are removed, never imported. */
function removeBrowserHistory(): void {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith("project-chat:")) window.localStorage.removeItem(key);
    }
  } catch {
    // Storage blocked: there is nothing we could have saved either.
  }
}

type SavedMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  finishReason: string | null;
  references?: ChatReference[];
};

function toUiMessage({ id, role, content, finishReason, references }: SavedMessage): ProjectChatMessage {
  const metadata = {
    ...(finishReason ? { finishReason } : {}),
    ...(references?.length ? { references } : {}),
  };
  return { id, role, parts: [{ type: "text", text: content }], ...(Object.keys(metadata).length > 0 ? { metadata } : {}) };
}

type ProjectChatContextValue = {
  chat: Chat<ProjectChatMessage>;
  workspaceSlug: string;
  projectKey: string;
  locale: "en" | "ja";
  /** State of the conversation on screen. */
  status: LoadState;
  view: "chat" | "history";
  history: ProjectChatHistoryState;
  finishedCount: number;
  /** Chips attached to the conversation on screen. */
  references: ChatReference[];
  addReferences: (chatId: string, added: ChatReference[]) => void;
  removeReferences: (chatId: string, removed: ReferenceId[]) => void;
  /** Removes a chip and saves that at once. False, with the chip back, when the server could not. */
  detachReference: (chatId: string, reference: ChatReference) => Promise<boolean>;
  /** Opens the most recent saved chat, the first time the chat is shown. */
  ensureLoaded: () => void;
  retryLoad: () => void;
  newChat: () => void;
  openChat: (chatId: string) => void;
  /** False when the server could not delete it. */
  deleteChat: (chatId: string) => Promise<boolean>;
  showHistory: () => void;
  showChat: () => void;
};

const ProjectChatContext = React.createContext<ProjectChatContextValue | null>(null);

export function useProjectChat(): ProjectChatContextValue {
  const value = React.useContext(ProjectChatContext);
  if (!value) throw new Error("useProjectChat must be used within ProjectChatProvider");
  return value;
}

type ProjectChatProviderProps = {
  workspaceId: string;
  workspaceSlug: string;
  projectKey: string;
  projectId: string;
  locale: "en" | "ja";
  children: React.ReactNode;
};

export function ProjectChatProvider({ workspaceId, workspaceSlug, projectKey, projectId, locale, children }: ProjectChatProviderProps) {
  const [finishedCount, setFinishedCount] = React.useState(0);
  const [status, setStatus] = React.useState<LoadState>("loading");
  const [view, setView] = React.useState<"chat" | "history">("chat");
  const [history, setHistory] = React.useState<ProjectChatHistoryState>({ status: "loading", chats: [] });

  // Per chat, so switching conversations swaps the chips. The ref is what the transport reads.
  const [referencesByChat, setReferencesByChat] = React.useState<Record<string, ChatReference[]>>({});
  const referencesRef = React.useRef(referencesByChat);
  const updateReferences = React.useCallback((chatId: string, update: (current: ChatReference[]) => ChatReference[]) => {
    const next = { ...referencesRef.current, [chatId]: update(referencesRef.current[chatId] ?? []) };
    referencesRef.current = next;
    setReferencesByChat(next);
  }, []);
  const addReferences = React.useCallback(
    (chatId: string, added: ChatReference[]) =>
      updateReferences(chatId, (current) => {
        const fresh = added.filter((ref) => !current.some((item) => item.id === ref.id));
        return [...current, ...fresh].slice(0, MAX_REFERENCES);
      }),
    [updateReferences],
  );
  const removeReferences = React.useCallback(
    (chatId: string, removed: ReferenceId[]) =>
      updateReferences(chatId, (current) => current.filter((item) => !removed.some((ref) => ref.id === item.id))),
    [updateReferences],
  );

  const detachReference = React.useCallback(
    async (chatId: string, reference: ChatReference) => {
      removeReferences(chatId, [reference]);
      try {
        const result = await removeChatReferenceAction({
          ws: workspaceSlug,
          projectKey,
          chatId,
          reference: { kind: reference.kind, id: reference.id },
        });
        if (result.ok) return true;
      } catch {
        // Falls through to putting the chip back.
      }
      addReferences(chatId, [reference]);
      return false;
    },
    [workspaceSlug, projectKey, addReferences, removeReferences],
  );

  const transport = React.useMemo(
    () =>
      new DefaultChatTransport<ProjectChatMessage>({
        api: "/api/projects/chat",
        // Only the new question is sent; the server loads earlier turns itself.
        prepareSendMessagesRequest: ({ id, messages }) => {
          const question = messages.findLast((message) => message.role === "user");
          const content = (question?.parts ?? [])
            .map((part) => (part.type === "text" ? part.text : ""))
            .join("")
            .trim();
          const references = (referencesRef.current[id] ?? []).map((ref) => ({ kind: ref.kind, id: ref.id }));
          return { body: { projectId, workspaceId, locale, chatId: id, references, message: { id: question?.id, content } } };
        },
      }),
    [projectId, workspaceId, locale],
  );

  const activeRef = React.useRef<Chat<ProjectChatMessage> | null>(null);
  const createChat = React.useCallback(
    (id: string, messages: ProjectChatMessage[] = []) => {
      const next: Chat<ProjectChatMessage> = new Chat<ProjectChatMessage>({
        id,
        messages,
        transport,
        // A reply stopped by switching chats must not be announced on the next one.
        onFinish: () => {
          if (activeRef.current === next) setFinishedCount((count) => count + 1);
        },
      });
      return next;
    },
    [transport],
  );

  const [chat, setChat] = React.useState(() => createChat(newChatId()));
  activeRef.current ??= chat;

  // Bumped on every switch, so a slow load never replaces a chat chosen after it.
  const switchRef = React.useRef(0);
  const startedRef = React.useRef(false);
  const wantedRef = React.useRef<string | null>(null);
  const historyRequestRef = React.useRef(0);

  const activate = React.useCallback((next: Chat<ProjectChatMessage>) => {
    // The server keeps whatever part of the reply had arrived.
    if (activeRef.current !== next) void activeRef.current?.stop();
    activeRef.current = next;
    setChat(next);
    setStatus("ready");
  }, []);

  /** Loads `chatId`, or the most recent chat when it is null. */
  const load = React.useCallback(
    async (chatId: string | null) => {
      startedRef.current = true;
      wantedRef.current = chatId;
      switchRef.current += 1;
      const request = switchRef.current;
      setStatus("loading");
      const scope = { ws: workspaceSlug, projectKey };
      try {
        let id = chatId;
        if (!id) {
          const list = await listChatsAction(scope);
          if (!list.ok) throw new Error(list.error.code);
          id = list.data[0]?.id ?? null;
        }
        if (!id) {
          if (request === switchRef.current) setStatus("ready");
          return;
        }
        const found = await getChatAction({ ...scope, chatId: id });
        if (!found.ok) throw new Error(found.error.code);
        if (request === switchRef.current) {
          updateReferences(id, () => found.data.references ?? []);
          activate(createChat(id, found.data.messages.map(toUiMessage)));
        }
      } catch {
        if (request === switchRef.current) setStatus("error");
      }
    },
    [workspaceSlug, projectKey, activate, createChat, updateReferences],
  );

  const ensureLoaded = React.useCallback(() => {
    if (!startedRef.current) void load(null);
  }, [load]);

  const retryLoad = React.useCallback(() => void load(wantedRef.current), [load]);

  const newChat = React.useCallback(() => {
    startedRef.current = true;
    switchRef.current += 1;
    activate(createChat(newChatId()));
    setView("chat");
  }, [activate, createChat]);

  const openChat = React.useCallback(
    (chatId: string) => {
      setView("chat");
      if (activeRef.current?.id === chatId) {
        switchRef.current += 1;
        setStatus("ready");
        return;
      }
      void activeRef.current?.stop();
      void load(chatId);
    },
    [load],
  );

  const showHistory = React.useCallback(() => {
    setView("history");
    historyRequestRef.current += 1;
    const request = historyRequestRef.current;
    setHistory((previous) => ({ status: "loading", chats: previous.chats }));
    void listChatsAction({ ws: workspaceSlug, projectKey })
      .then((result) => {
        if (request !== historyRequestRef.current) return;
        setHistory(result.ok ? { status: "ready", chats: result.data } : { status: "error", chats: [] });
      })
      .catch(() => {
        if (request === historyRequestRef.current) setHistory({ status: "error", chats: [] });
      });
  }, [workspaceSlug, projectKey]);

  const showChat = React.useCallback(() => setView("chat"), []);

  const deleteChat = React.useCallback(
    async (chatId: string) => {
      try {
        const result = await deleteChatAction({ ws: workspaceSlug, projectKey, chatId });
        // "Not found" means nothing is saved under this id: already gone, or never stored.
        if (!result.ok && result.error.code !== "not_found") return false;
      } catch {
        return false;
      }
      setHistory((previous) => ({ ...previous, chats: previous.chats.filter((item) => item.id !== chatId) }));
      if (activeRef.current?.id === chatId) {
        switchRef.current += 1;
        activate(createChat(newChatId()));
      }
      return true;
    },
    [workspaceSlug, projectKey, activate, createChat],
  );

  React.useEffect(() => removeBrowserHistory(), []);

  // Stop any active reply only when leaving this project (provider unmounts).
  React.useEffect(() => () => void activeRef.current?.stop(), []);

  const value = React.useMemo(
    () => ({
      chat,
      workspaceSlug,
      projectKey,
      locale,
      status,
      view,
      history,
      finishedCount,
      references: referencesByChat[chat.id] ?? [],
      addReferences,
      removeReferences,
      detachReference,
      ensureLoaded,
      retryLoad,
      newChat,
      openChat,
      deleteChat,
      showHistory,
      showChat,
    }),
    [
      chat,
      workspaceSlug,
      projectKey,
      locale,
      status,
      view,
      history,
      finishedCount,
      referencesByChat,
      addReferences,
      removeReferences,
      detachReference,
      ensureLoaded,
      retryLoad,
      newChat,
      openChat,
      deleteChat,
      showHistory,
      showChat,
    ],
  );

  return <ProjectChatContext.Provider value={value}>{children}</ProjectChatContext.Provider>;
}
