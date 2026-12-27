"use client";

import { Chat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import * as React from "react";
import { chatTitle } from "@/lib/ai/chat-export";
import type { ChatReference, ChatSubject } from "@/lib/ai/reference-types";
import { newChatId, removeBrowserHistory } from "./project-chat-messages";
import type { ProjectChatHistoryState, ProjectChatMessage } from "./project-chat-provider";
import { useChatFiles } from "./use-chat-files";

type LoadState = ProjectChatHistoryState["status"];

/** Null ids are the chats of no project, such as a chat about a page in a space without one. */
export type ChatProjectScope = { workspaceId: string; workspaceSlug: string; projectId: string | null; projectKey: string | null };

export const slotKeyOf = (projectId: string | null) => projectId ?? "none";

/** What one project's chat keeps while its pages are not on screen. */
type ChatSlot = {
  chat: Chat<ProjectChatMessage>;
  status: LoadState;
  view: "chat" | "history";
  history: ProjectChatHistoryState;
  finishedCount: number;
  /** Bumped on every switch, so a slow load never replaces a chat chosen after it. */
  switchId: number;
  started: boolean;
  wanted: string | null;
  wantedSubject: ChatSubject | null;
  /** Whether the chat was left open on a ticket page, so it stays open on the next one. */
  panelOpen: boolean;
  historyRequest: number;
};

/**
 * Holds every project's conversation for as long as the workspace is open, so a
 * draft, an upload or a reply still arriving survives moving around the workspace.
 */
function useChatStore(workspaceSlug: string) {
  const slotsRef = React.useRef(new Map<string, ChatSlot>());
  const [version, render] = React.useReducer((count: number) => count + 1, 0);
  const localeRef = React.useRef<"en" | "ja">("en");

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

  const [subjects, setSubjects] = React.useState<Record<string, ChatSubject | null>>({});
  const subjectsRef = React.useRef(subjects);
  const setSubject = React.useCallback((chatId: string, subject: ChatSubject | null) => {
    subjectsRef.current = { ...subjectsRef.current, [chatId]: subject };
    setSubjects(subjectsRef.current);
  }, []);

  // Every chat in the workspace, for the full screen view. The ref is read by row actions.
  const [workspaceHistory, setWorkspaceState] = React.useState<ProjectChatHistoryState>({ status: "loading", chats: [], folders: [] });
  const workspaceHistoryRef = React.useRef(workspaceHistory);
  const workspaceRequestRef = React.useRef(0);
  const setWorkspaceHistory = React.useCallback((update: (previous: ProjectChatHistoryState) => ProjectChatHistoryState) => {
    workspaceHistoryRef.current = update(workspaceHistoryRef.current);
    setWorkspaceState(workspaceHistoryRef.current);
  }, []);
  /** The project last picked in the full screen view. */
  const fullProjectRef = React.useRef<string | null>(null);

  const [titles, setTitles] = React.useState<Record<string, string>>({});
  const files = useChatFiles(workspaceSlug);

  /** Changes a project's slot and re-renders its readers. */
  const patch = React.useCallback((slotKey: string, change: Partial<ChatSlot> | ((current: ChatSlot) => Partial<ChatSlot>)) => {
    const current = slotsRef.current.get(slotKey);
    if (!current) return;
    slotsRef.current.set(slotKey, { ...current, ...(typeof change === "function" ? change(current) : change) });
    render();
  }, []);

  const createChat = React.useCallback(
    ({ projectId, workspaceId }: ChatProjectScope, id: string, messages: ProjectChatMessage[] = []) => {
      // One transport per chat: a reply keeps its own project after the reader moves to another.
      const transport = new DefaultChatTransport<ProjectChatMessage>({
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
          const locale = localeRef.current;
          const about = subjectsRef.current[id];
          const subject = about ? { kind: about.kind, id: about.id } : undefined;
          const message = { id: question?.id, content };
          return { body: { projectId, workspaceId, locale, chatId: id, subject, references, fileIds, message } };
        },
      });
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
          const slotKey = slotKeyOf(projectId);
          if (slotsRef.current.get(slotKey)?.chat === next) patch(slotKey, (slot) => ({ finishedCount: slot.finishedCount + 1 }));
        },
      });
      return next;
    },
    [patch],
  );

  /** The project's slot, made with an empty chat on the first visit. */
  const slotFor = React.useCallback(
    (scope: ChatProjectScope): ChatSlot => {
      let slot = slotsRef.current.get(slotKeyOf(scope.projectId));
      if (!slot) {
        slot = {
          chat: createChat(scope, newChatId()),
          status: "loading",
          view: "chat",
          history: { status: "loading", chats: [], folders: [] },
          finishedCount: 0,
          switchId: 0,
          started: false,
          wanted: null,
          wantedSubject: null,
          panelOpen: false,
          historyRequest: 0,
        };
        slotsRef.current.set(slotKeyOf(scope.projectId), slot);
      }
      return slot;
    },
    [createChat],
  );

  /** Swaps a deleted chat for an empty one, in whichever project has it open. */
  const discard = React.useCallback(
    (workspaceId: string, chatId: string) => {
      for (const [key, slot] of slotsRef.current) {
        if (slot.chat.id !== chatId) continue;
        void slot.chat.stop();
        const projectId = key === slotKeyOf(null) ? null : key;
        const chat = createChat({ workspaceId, workspaceSlug, projectId, projectKey: null }, newChatId());
        patch(key, { chat, status: "ready", started: true, switchId: slot.switchId + 1 });
      }
    },
    [createChat, patch, workspaceSlug],
  );

  React.useEffect(() => removeBrowserHistory(), []);

  // Stop active replies only when leaving the workspace (the store unmounts).
  React.useEffect(
    () => () => {
      for (const slot of slotsRef.current.values()) void slot.chat.stop();
    },
    [],
  );

  return React.useMemo(
    () => ({
      version,
      slotsRef,
      localeRef,
      draftsRef,
      getDraft,
      setDraft,
      referencesByChat,
      updateReferences,
      subjects,
      subjectsRef,
      setSubject,
      titles,
      setTitles,
      files,
      patch,
      createChat,
      slotFor,
      discard,
      workspaceHistory,
      workspaceHistoryRef,
      workspaceRequestRef,
      setWorkspaceHistory,
      fullProjectRef,
    }),
    [
      version,
      getDraft,
      setDraft,
      referencesByChat,
      updateReferences,
      subjects,
      setSubject,
      titles,
      files,
      patch,
      createChat,
      slotFor,
      discard,
      workspaceHistory,
      setWorkspaceHistory,
    ],
  );
}

export type ChatStore = ReturnType<typeof useChatStore>;

export const ProjectChatStoreContext = React.createContext<ReturnType<typeof useChatStore> | null>(null);

/** Goes in the workspace layout, above every `ProjectChatProvider`. */
export function ProjectChatStoreProvider({ workspaceSlug, children }: { workspaceSlug: string; children: React.ReactNode }) {
  const store = useChatStore(workspaceSlug);
  return <ProjectChatStoreContext.Provider value={store}>{children}</ProjectChatStoreContext.Provider>;
}
