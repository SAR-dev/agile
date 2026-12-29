"use client";

import * as React from "react";
import {
  createFolderAction,
  deleteChatAction,
  deleteFolderAction,
  listChatsAction,
  listFoldersAction,
  listWorkspaceChatsAction,
  moveChatAction,
  pinChatAction,
  renameChatAction,
  setChatEmojiAction,
  updateFolderAction,
} from "@/app/actions/project-chat";
import type { ChatChangeResult, ProjectChatHistoryState } from "./project-chat-provider";
import { type ChatProjectScope, type ChatStore, slotKeyOf } from "./project-chat-store";

type Props = {
  store: ChatStore;
  scope: ChatProjectScope;
  /** History is the workspace-wide list rather than this project's. */
  everywhere: boolean;
  /** A chat's own project, which the workspace-wide list may put elsewhere. */
  projectKeyOf: (chatId: string) => string | null;
  slotNow: () => ReturnType<ChatStore["slotFor"]> | undefined;
};

/** Reading the saved chats and changing them. */
export function useChatHistoryActions({ store, scope, everywhere, projectKeyOf, slotNow }: Props) {
  const { patch, draftsRef, setTitles, discard, workspaceRequestRef, setWorkspaceHistory } = store;
  const { workspaceId, workspaceSlug, projectId, projectKey } = scope;
  const slotKey = slotKeyOf(projectId);

  const setHistory = React.useCallback(
    (update: (previous: ProjectChatHistoryState) => ProjectChatHistoryState) => {
      if (everywhere) setWorkspaceHistory(update);
      else patch(slotKey, (slot) => ({ history: update(slot.history) }));
    },
    [everywhere, setWorkspaceHistory, patch, slotKey],
  );

  const refreshHistory = React.useCallback(() => {
    let current: () => boolean;
    if (everywhere) {
      const request = ++workspaceRequestRef.current;
      current = () => request === workspaceRequestRef.current;
    } else {
      const request = (slotNow()?.historyRequest ?? 0) + 1;
      patch(slotKey, { historyRequest: request });
      current = () => request === slotNow()?.historyRequest;
    }
    setHistory((previous) => ({ ...previous, status: "loading" }));
    const failed: ProjectChatHistoryState = { status: "error", chats: [], folders: [] };
    const target = { ws: workspaceSlug, projectKey };
    const chatList = everywhere ? listWorkspaceChatsAction({ ws: workspaceSlug }) : listChatsAction(target);
    void Promise.all([chatList, listFoldersAction(target)])
      .then(([chats, folders]) => {
        if (current()) {
          setHistory(() => (chats.ok && folders.ok ? { status: "ready", chats: chats.data, folders: folders.data } : failed));
        }
      })
      .catch(() => {
        if (current()) setHistory(() => failed);
      });
  }, [everywhere, workspaceRequestRef, workspaceSlug, projectKey, slotKey, slotNow, patch, setHistory]);

  const showHistory = React.useCallback(() => {
    patch(slotKey, { view: "history" });
    refreshHistory();
  }, [patch, slotKey, refreshHistory]);

  const showChat = React.useCallback(() => patch(slotKey, { view: "chat" }), [patch, slotKey]);

  const deleteChat = React.useCallback(
    async (chatId: string) => {
      try {
        const result = await deleteChatAction({ ws: workspaceSlug, projectKey: projectKeyOf(chatId), chatId });
        // "Not found" means nothing is saved under this id: already gone, or never stored.
        if (!result.ok && result.error.code !== "not_found") return false;
      } catch {
        return false;
      }
      draftsRef.current.delete(chatId);
      setHistory((previous) => ({ ...previous, chats: previous.chats.filter((item) => item.id !== chatId) }));
      discard(workspaceId, chatId);
      return true;
    },
    [workspaceSlug, workspaceId, projectKeyOf, draftsRef, setHistory, discard],
  );

  const renameChat = React.useCallback(
    async (chatId: string, title: string): Promise<ChatChangeResult> => {
      try {
        const result = await renameChatAction({ ws: workspaceSlug, projectKey: projectKeyOf(chatId), chatId, title });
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
    [workspaceSlug, projectKeyOf, setHistory, setTitles],
  );

  /** Saves a change to the list, then reads it again, since the server decides order and grouping. */
  const changeHistory = React.useCallback(
    async (
      action: (scope: { ws: string; projectKey: string | null }) => Promise<{ ok: true } | { ok: false; error: { message: string } }>,
      /** The chat being changed, when there is one. */
      chatId?: string,
    ): Promise<ChatChangeResult> => {
      try {
        const result = await action({ ws: workspaceSlug, projectKey: chatId ? projectKeyOf(chatId) : projectKey });
        if (!result.ok) return { ok: false, message: result.error.message };
      } catch {
        return { ok: false };
      }
      refreshHistory();
      return { ok: true };
    },
    [workspaceSlug, projectKey, projectKeyOf, refreshHistory],
  );

  const setPinned = React.useCallback(
    (chatId: string, pinned: boolean) => changeHistory((scope) => pinChatAction({ ...scope, chatId, pinned }), chatId),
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
    (chatId: string, folderId: string | null) => changeHistory((scope) => moveChatAction({ ...scope, chatId, folderId }), chatId),
    [changeHistory],
  );
  const setChatEmoji = React.useCallback(
    (chatId: string, emoji: string | null) => changeHistory((scope) => setChatEmojiAction({ ...scope, chatId, emoji }), chatId),
    [changeHistory],
  );

  return {
    refreshHistory,
    showHistory,
    showChat,
    deleteChat,
    renameChat,
    setPinned,
    saveFolder,
    deleteFolder,
    moveChat,
    setChatEmoji,
  };
}
