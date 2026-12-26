"use client";

import { Chat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { DefaultChatTransport } from "ai";
import * as React from "react";
import {
  createFolderAction,
  deleteChatAction,
  deleteFolderAction,
  getChatAction,
  listChatsAction,
  listFoldersAction,
  moveChatAction,
  pinChatAction,
  removeChatReferenceAction,
  renameChatAction,
  setChatEmojiAction,
  updateFolderAction,
} from "@/app/actions/project-chat";
import { chatTitle } from "@/lib/ai/chat-export";
import type { ChatFileView, ChatUploads } from "@/lib/ai/chat-file-limits";
import { type ChatReference, MAX_REFERENCES, type ReferenceFile, type ReferenceId } from "@/lib/ai/reference-types";
import type { PendingChatFile } from "./project-chat-files";
import { useChatFiles } from "./use-chat-files";

export type ProjectChatUser = { id: string; name: string; avatarUrl?: string | null };

export type ProjectChatMessageMetadata = {
  /** ISO time the message was written. */
  createdAt?: string;
  omitted?: number;
  finishReason?: string;
  references?: ChatReference[];
  /** Picked up from the question's text, so they become chips. */
  added?: ChatReference[];
  missing?: ReferenceId[];
  shortened?: string[];
  shortenedFiles?: string[];
  /** Uploaded with a question. */
  files?: ChatFileView[];
  /** Attachments of what a reply referenced. */
  referenceFiles?: ReferenceFile[];
};

export type ProjectChatMessage = UIMessage<ProjectChatMessageMetadata>;

export type ProjectChatSummary = {
  id: string;
  title: string;
  updatedAt: Date;
  pinnedAt: Date | null;
  folderId: string | null;
  emoji: string | null;
};

export type ProjectChatFolder = { id: string; name: string; emoji: string | null };

/** `message` is the server's reason, when it gave one. */
export type ChatChangeResult = { ok: true } | { ok: false; message?: string };

type LoadState = "loading" | "ready" | "error";

export type ProjectChatHistoryState = { status: LoadState; chats: ProjectChatSummary[]; folders: ProjectChatFolder[] };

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
  createdAt?: Date;
  files?: ChatFileView[];
  referenceFiles?: ReferenceFile[];
};

function toUiMessage({ id, role, content, finishReason, references, createdAt, files, referenceFiles }: SavedMessage): ProjectChatMessage {
  const metadata = {
    ...(createdAt ? { createdAt: createdAt.toISOString() } : {}),
    ...(finishReason ? { finishReason } : {}),
    ...(references?.length ? { references } : {}),
    ...(files?.length ? { files } : {}),
    ...(referenceFiles?.length ? { referenceFiles } : {}),
  };
  return { id, role, parts: [{ type: "text", text: content }], ...(Object.keys(metadata).length > 0 ? { metadata } : {}) };
}

type ProjectChatContextValue = {
  chat: Chat<ProjectChatMessage>;
  workspaceSlug: string;
  projectKey: string;
  locale: "en" | "ja";
  /** The signed-in person, for their avatar beside their questions. */
  user?: ProjectChatUser;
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
  /** What can be attached besides text files. */
  uploads: ChatUploads;
  /** Files waiting to be sent with the next question of the chat on screen. */
  pendingFiles: PendingChatFile[];
  addFiles: (chatId: string, added: readonly File[]) => void;
  removeFile: (chatId: string, file: PendingChatFile) => void;
  clearFiles: (chatId: string) => void;
  /** Opens the most recent saved chat, the first time the chat is shown. */
  ensureLoaded: () => void;
  /** Unsent text per chat, kept in memory only, so a reload clears it. */
  getDraft: (chatId: string) => string;
  setDraft: (chatId: string, text: string) => void;
  retryLoad: () => void;
  newChat: () => void;
  openChat: (chatId: string) => void;
  /** False when the server could not delete it. */
  deleteChat: (chatId: string) => Promise<boolean>;
  /** Title of the conversation on screen. Null until it is saved. */
  title: string | null;
  renameChat: (chatId: string, title: string) => Promise<ChatChangeResult>;
  setPinned: (chatId: string, pinned: boolean) => Promise<ChatChangeResult>;
  /** Creates a folder when `folderId` is null. */
  saveFolder: (folderId: string | null, input: { name: string; emoji: string | null }) => Promise<ChatChangeResult>;
  deleteFolder: (folderId: string) => Promise<ChatChangeResult>;
  moveChat: (chatId: string, folderId: string | null) => Promise<ChatChangeResult>;
  setChatEmoji: (chatId: string, emoji: string | null) => Promise<ChatChangeResult>;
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
  user?: ProjectChatUser;
  /** What the workspace allows to be attached besides text. The server enforces this too. */
  pdfUploads?: boolean;
  imageUploads?: boolean;
  children: React.ReactNode;
};

export function ProjectChatProvider({
  workspaceId,
  workspaceSlug,
  projectKey,
  projectId,
  locale,
  user,
  pdfUploads = false,
  imageUploads = false,
  children,
}: ProjectChatProviderProps) {
  const [finishedCount, setFinishedCount] = React.useState(0);
  const [status, setStatus] = React.useState<LoadState>("loading");
  const [view, setView] = React.useState<"chat" | "history">("chat");
  const [history, setHistory] = React.useState<ProjectChatHistoryState>({ status: "loading", chats: [], folders: [] });

  // A ref: typing must not re-render everything that reads this context.
  const draftsRef = React.useRef(new Map<string, string>());
  const getDraft = React.useCallback((chatId: string) => draftsRef.current.get(chatId) ?? "", []);
  const setDraft = React.useCallback((chatId: string, text: string) => {
    if (text) draftsRef.current.set(chatId, text);
    else draftsRef.current.delete(chatId);
  }, []);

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

  const uploads = React.useMemo(() => ({ pdf: pdfUploads, images: imageUploads }), [pdfUploads, imageUploads]);
  const { filesByChat, addFiles, removeFile, clearFiles } = useChatFiles(workspaceSlug, projectKey, uploads);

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
          const fileIds = question?.metadata?.files?.map((file) => file.id);
          return { body: { projectId, workspaceId, locale, chatId: id, references, fileIds, message: { id: question?.id, content } } };
        },
      }),
    [projectId, workspaceId, locale],
  );

  const [titles, setTitles] = React.useState<Record<string, string>>({});
  const activeRef = React.useRef<Chat<ProjectChatMessage> | null>(null);
  const createChat = React.useCallback(
    (id: string, messages: ProjectChatMessage[] = []) => {
      const next: Chat<ProjectChatMessage> = new Chat<ProjectChatMessage>({
        id,
        messages,
        transport,
        // A reply stopped by switching chats must not be announced on the next one.
        onFinish: () => {
          // A reply means the question was saved, so a new chat now has a title.
          if (next.messages.at(-1)?.role === "assistant") {
            const first = next.messages.map((message) => ({
              role: message.role,
              text: (message.parts ?? []).map((part) => (part.type === "text" ? part.text : "")).join(""),
            }));
            setTitles((current) => (current[id] ? current : { ...current, [id]: chatTitle(first) }));
          }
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
          const chatId = id;
          setTitles((current) => ({ ...current, [chatId]: found.data.title }));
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
    setHistory((previous) => ({ ...previous, status: "loading" }));
    const failed: ProjectChatHistoryState = { status: "error", chats: [], folders: [] };
    const scope = { ws: workspaceSlug, projectKey };
    void Promise.all([listChatsAction(scope), listFoldersAction(scope)])
      .then(([chats, folders]) => {
        if (request !== historyRequestRef.current) return;
        setHistory(chats.ok && folders.ok ? { status: "ready", chats: chats.data, folders: folders.data } : failed);
      })
      .catch(() => {
        if (request === historyRequestRef.current) setHistory(failed);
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
      draftsRef.current.delete(chatId);
      setHistory((previous) => ({ ...previous, chats: previous.chats.filter((item) => item.id !== chatId) }));
      if (activeRef.current?.id === chatId) {
        switchRef.current += 1;
        activate(createChat(newChatId()));
      }
      return true;
    },
    [workspaceSlug, projectKey, activate, createChat],
  );

  const renameChat = React.useCallback(
    async (chatId: string, title: string): Promise<ChatChangeResult> => {
      try {
        const result = await renameChatAction({ ws: workspaceSlug, projectKey, chatId, title });
        if (!result.ok) return { ok: false, message: result.error.message };
        const saved = result.data;
        setTitles((current) => ({ ...current, [chatId]: saved }));
        setHistory((previous) => ({
          ...previous,
          chats: previous.chats.map((item) => (item.id === chatId ? { ...item, title: saved } : item)),
        }));
        return { ok: true };
      } catch {
        return { ok: false };
      }
    },
    [workspaceSlug, projectKey],
  );

  /** Saves a change to the list, then reads it again, since the server decides order and grouping. */
  const changeHistory = React.useCallback(
    async (
      action: (scope: { ws: string; projectKey: string }) => Promise<{ ok: true } | { ok: false; error: { message: string } }>,
    ): Promise<ChatChangeResult> => {
      try {
        const result = await action({ ws: workspaceSlug, projectKey });
        if (!result.ok) return { ok: false, message: result.error.message };
      } catch {
        return { ok: false };
      }
      showHistory();
      return { ok: true };
    },
    [workspaceSlug, projectKey, showHistory],
  );

  const setPinned = React.useCallback(
    (chatId: string, pinned: boolean) => changeHistory((scope) => pinChatAction({ ...scope, chatId, pinned })),
    [changeHistory],
  );
  const saveFolder = React.useCallback(
    (folderId: string | null, input: { name: string; emoji: string | null }) =>
      changeHistory((scope) =>
        folderId ? updateFolderAction({ ...scope, ...input, folderId }) : createFolderAction({ ...scope, ...input }),
      ),
    [changeHistory],
  );
  const deleteFolder = React.useCallback(
    (folderId: string) => changeHistory((scope) => deleteFolderAction({ ...scope, folderId })),
    [changeHistory],
  );
  const moveChat = React.useCallback(
    (chatId: string, folderId: string | null) => changeHistory((scope) => moveChatAction({ ...scope, chatId, folderId })),
    [changeHistory],
  );
  const setChatEmoji = React.useCallback(
    (chatId: string, emoji: string | null) => changeHistory((scope) => setChatEmojiAction({ ...scope, chatId, emoji })),
    [changeHistory],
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
      user,
      status,
      view,
      history,
      finishedCount,
      references: referencesByChat[chat.id] ?? [],
      addReferences,
      removeReferences,
      detachReference,
      uploads,
      pendingFiles: filesByChat[chat.id] ?? [],
      addFiles,
      removeFile,
      clearFiles,
      ensureLoaded,
      getDraft,
      setDraft,
      retryLoad,
      newChat,
      openChat,
      deleteChat,
      title: titles[chat.id] ?? null,
      renameChat,
      setPinned,
      saveFolder,
      deleteFolder,
      moveChat,
      setChatEmoji,
      showHistory,
      showChat,
    }),
    [
      chat,
      workspaceSlug,
      projectKey,
      locale,
      user,
      status,
      view,
      history,
      finishedCount,
      referencesByChat,
      addReferences,
      removeReferences,
      detachReference,
      uploads,
      filesByChat,
      addFiles,
      removeFile,
      clearFiles,
      ensureLoaded,
      getDraft,
      setDraft,
      retryLoad,
      newChat,
      openChat,
      deleteChat,
      titles,
      renameChat,
      setPinned,
      saveFolder,
      deleteFolder,
      moveChat,
      setChatEmoji,
      showHistory,
      showChat,
    ],
  );

  return <ProjectChatContext.Provider value={value}>{children}</ProjectChatContext.Provider>;
}
