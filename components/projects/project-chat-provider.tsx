"use client";

import type { Chat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import * as React from "react";
import {
  createFolderAction,
  deleteChatAction,
  deleteFolderAction,
  getChatAction,
  latestSubjectChatAction,
  listChatsAction,
  listFoldersAction,
  moveChatAction,
  pinChatAction,
  removeChatReferenceAction,
  renameChatAction,
  setChatEmojiAction,
  updateFolderAction,
} from "@/app/actions/project-chat";
import type { ChatFileView, ChatUploads } from "@/lib/ai/chat-file-limits";
import { type ChatReference, type ChatSubject, MAX_REFERENCES, type ReferenceFile, type ReferenceId } from "@/lib/ai/reference-types";
import type { PendingChatFile } from "./project-chat-files";
import { newChatId, toUiMessage } from "./project-chat-messages";
import { ProjectChatStoreContext, ProjectChatStoreProvider, slotKeyOf } from "./project-chat-store";
import { useSubjectChat } from "./use-subject-chat";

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
  /** Parts of the ticket context that did not fit. */
  contextShortened?: string[];
  contextCommentsCut?: boolean;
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

type ProjectChatContextValue = {
  chat: Chat<ProjectChatMessage>;
  workspaceSlug: string;
  /** Null for the chats of no project. */
  projectKey: string | null;
  locale: "en" | "ja";
  /** The signed-in person, for their avatar beside their questions. */
  user?: ProjectChatUser;
  /** State of the conversation on screen. */
  status: LoadState;
  view: "chat" | "history";
  history: ProjectChatHistoryState;
  finishedCount: number;
  /** The ticket or page the conversation on screen is about. */
  subject: ChatSubject | null;
  /** Continues the last chat about a ticket or page, or starts one. */
  openAbout: (subject: ChatSubject) => void;
  newChatAbout: (subject: ChatSubject) => void;
  /** False, with the context back, when the server could not remove it. */
  removeSubject: () => Promise<boolean>;
  panelWasOpen: () => boolean;
  rememberPanel: (open: boolean) => void;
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
  /** Reads the saved chats again without leaving the conversation. */
  refreshHistory: () => void;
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
  projectKey: string | null;
  projectId: string | null;
  locale: "en" | "ja";
  user?: ProjectChatUser;
  /** What the workspace allows to be attached besides text. The server enforces this too. */
  pdfUploads?: boolean;
  imageUploads?: boolean;
  children: React.ReactNode;
};

/** The view of one project's chats, or of those without a project. Without a store above it, it keeps its own. */
export function ProjectChatProvider(props: ProjectChatProviderProps) {
  const store = React.useContext(ProjectChatStoreContext);
  if (store) return <ScopedChat {...props} />;
  return (
    <ProjectChatStoreProvider workspaceSlug={props.workspaceSlug}>
      <ScopedChat {...props} />
    </ProjectChatStoreProvider>
  );
}

function ScopedChat({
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
  const store = React.useContext(ProjectChatStoreContext);
  if (!store) throw new Error("ScopedChat needs a ProjectChatStoreProvider");
  const { slotsRef, draftsRef, getDraft, setDraft, referencesByChat, updateReferences, titles, setTitles, patch, createChat } = store;
  const { subjects, setSubject } = store;
  store.localeRef.current = locale;

  const slotKey = slotKeyOf(projectId);
  const scope = React.useMemo(
    () => ({ workspaceId, workspaceSlug, projectId, projectKey }),
    [workspaceId, workspaceSlug, projectId, projectKey],
  );
  const { chat, status, view, history, finishedCount } = store.slotFor(scope);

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
  const { filesByChat, addFiles: addUploads, removeFile: removeUpload, clearFiles } = store.files;
  const addFiles = React.useCallback(
    (chatId: string, added: readonly File[]) => addUploads({ projectKey, uploads }, chatId, added),
    [addUploads, projectKey, uploads],
  );
  const removeFile = React.useCallback(
    (chatId: string, file: PendingChatFile) => removeUpload(projectKey, chatId, file),
    [removeUpload, projectKey],
  );

  const slotNow = React.useCallback(() => slotsRef.current.get(slotKey), [slotsRef, slotKey]);

  /** Starts a switch of conversation and returns its number. */
  const nextSwitch = React.useCallback(() => {
    const switchId = (slotNow()?.switchId ?? 0) + 1;
    patch(slotKey, { switchId, started: true });
    return switchId;
  }, [slotNow, patch, slotKey]);

  const activate = React.useCallback(
    (next: Chat<ProjectChatMessage>) => {
      // The server keeps whatever part of the reply had arrived.
      const previous = slotNow()?.chat;
      if (previous !== next) void previous?.stop();
      patch(slotKey, { chat: next, status: "ready" });
    },
    [slotNow, patch, slotKey],
  );

  /** Loads `chatId`. When it is null: the last chat about `about`, or else the most recent chat. */
  const load = React.useCallback(
    async (chatId: string | null, about: ChatSubject | null = null) => {
      const request = nextSwitch();
      patch(slotKey, { wanted: chatId, wantedSubject: about, status: "loading" });
      const current = () => request === slotNow()?.switchId;
      const target = { ws: workspaceSlug, projectKey };
      try {
        let id = chatId;
        if (!id && about) {
          const latest = await latestSubjectChatAction({ ...target, subject: { kind: about.kind, id: about.id } });
          if (!latest.ok) throw new Error(latest.error.code);
          id = latest.data;
          if (!id) {
            if (!current()) return;
            const fresh = newChatId();
            setSubject(fresh, about);
            activate(createChat(scope, fresh));
            return;
          }
        }
        if (!id) {
          const list = await listChatsAction(target);
          if (!list.ok) throw new Error(list.error.code);
          id = list.data[0]?.id ?? null;
        }
        if (!id) {
          if (current()) patch(slotKey, { status: "ready" });
          return;
        }
        const found = await getChatAction({ ...target, chatId: id });
        if (!found.ok) throw new Error(found.error.code);
        if (current()) {
          updateReferences(id, () => found.data.references ?? []);
          setSubject(id, found.data.subject ?? null);
          const chatId = id;
          setTitles((titles) => ({ ...titles, [chatId]: found.data.title }));
          activate(createChat(scope, id, found.data.messages.map(toUiMessage)));
        }
      } catch {
        if (current()) patch(slotKey, { status: "error" });
      }
    },
    [scope, workspaceSlug, projectKey, slotKey, nextSwitch, patch, slotNow, activate, createChat, updateReferences, setTitles, setSubject],
  );

  const ensureLoaded = React.useCallback(() => {
    if (!slotNow()?.started) void load(null);
  }, [slotNow, load]);

  const retryLoad = React.useCallback(() => void load(slotNow()?.wanted ?? null, slotNow()?.wantedSubject), [slotNow, load]);

  const { openAbout, newChatAbout, removeSubject, panelWasOpen, rememberPanel } = useSubjectChat({
    store,
    scope,
    slotNow,
    nextSwitch,
    activate,
    load,
  });

  const newChat = React.useCallback(() => {
    nextSwitch();
    activate(createChat(scope, newChatId()));
    patch(slotKey, { view: "chat" });
  }, [nextSwitch, activate, createChat, scope, patch, slotKey]);

  const openChat = React.useCallback(
    (chatId: string) => {
      patch(slotKey, { view: "chat" });
      const open = slotNow()?.chat;
      if (open?.id === chatId) {
        nextSwitch();
        patch(slotKey, { status: "ready" });
        return;
      }
      void open?.stop();
      void load(chatId);
    },
    [patch, slotKey, slotNow, nextSwitch, load],
  );

  const setHistory = React.useCallback(
    (update: (previous: ProjectChatHistoryState) => ProjectChatHistoryState) =>
      patch(slotKey, (slot) => ({ history: update(slot.history) })),
    [patch, slotKey],
  );

  const refreshHistory = React.useCallback(() => {
    const request = (slotNow()?.historyRequest ?? 0) + 1;
    patch(slotKey, (slot) => ({ historyRequest: request, history: { ...slot.history, status: "loading" } }));
    const failed: ProjectChatHistoryState = { status: "error", chats: [], folders: [] };
    const target = { ws: workspaceSlug, projectKey };
    const current = () => request === slotNow()?.historyRequest;
    void Promise.all([listChatsAction(target), listFoldersAction(target)])
      .then(([chats, folders]) => {
        if (!current()) return;
        patch(slotKey, {
          history: chats.ok && folders.ok ? { status: "ready", chats: chats.data, folders: folders.data } : failed,
        });
      })
      .catch(() => {
        if (current()) patch(slotKey, { history: failed });
      });
  }, [workspaceSlug, projectKey, slotKey, slotNow, patch]);

  const showHistory = React.useCallback(() => {
    patch(slotKey, { view: "history" });
    refreshHistory();
  }, [patch, slotKey, refreshHistory]);

  const showChat = React.useCallback(() => patch(slotKey, { view: "chat" }), [patch, slotKey]);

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
      if (slotNow()?.chat.id === chatId) {
        nextSwitch();
        activate(createChat(scope, newChatId()));
      }
      return true;
    },
    [workspaceSlug, projectKey, scope, draftsRef, setHistory, slotNow, nextSwitch, activate, createChat],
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
    [workspaceSlug, projectKey, setHistory, setTitles],
  );

  /** Saves a change to the list, then reads it again, since the server decides order and grouping. */
  const changeHistory = React.useCallback(
    async (
      action: (scope: { ws: string; projectKey: string | null }) => Promise<{ ok: true } | { ok: false; error: { message: string } }>,
    ): Promise<ChatChangeResult> => {
      try {
        const result = await action({ ws: workspaceSlug, projectKey });
        if (!result.ok) return { ok: false, message: result.error.message };
      } catch {
        return { ok: false };
      }
      refreshHistory();
      return { ok: true };
    },
    [workspaceSlug, projectKey, refreshHistory],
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
      subject: subjects[chat.id] ?? null,
      openAbout,
      newChatAbout,
      removeSubject,
      panelWasOpen,
      rememberPanel,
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
      refreshHistory,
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
      subjects,
      openAbout,
      newChatAbout,
      removeSubject,
      panelWasOpen,
      rememberPanel,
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
      refreshHistory,
      showChat,
    ],
  );

  return <ProjectChatContext.Provider value={value}>{children}</ProjectChatContext.Provider>;
}
