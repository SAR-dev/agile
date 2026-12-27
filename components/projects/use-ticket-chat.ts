"use client";

import type { Chat } from "@ai-sdk/react";
import * as React from "react";
import { removeChatSubjectAction } from "@/app/actions/project-chat";
import type { ChatSubject } from "@/lib/ai/reference-types";
import { newChatId } from "./project-chat-messages";
import type { ProjectChatMessage } from "./project-chat-provider";
import type { ChatProjectScope, ChatStore } from "./project-chat-store";

type Props = {
  store: ChatStore;
  scope: ChatProjectScope;
  slotNow: () => ReturnType<ChatStore["slotFor"]> | undefined;
  nextSwitch: () => number;
  activate: (next: Chat<ProjectChatMessage>) => void;
  load: (chatId: string | null, about?: ChatSubject | null) => Promise<void>;
};

/** The parts of a project's chat that concern the ticket it is about. */
export function useTicketChat({ store, scope, slotNow, nextSwitch, activate, load }: Props) {
  const { subjectsRef, setSubject, createChat, patch } = store;
  const { projectId, projectKey, workspaceSlug } = scope;

  const openForTicket = React.useCallback(
    (ticket: ChatSubject) => {
      patch(projectId, { view: "chat" });
      const slot = slotNow();
      if (slot?.started && slot.status === "ready" && subjectsRef.current[slot.chat.id]?.id === ticket.id) return;
      void load(null, ticket);
    },
    [patch, projectId, slotNow, subjectsRef, load],
  );

  const newChatAbout = React.useCallback(
    (ticket: ChatSubject) => {
      nextSwitch();
      const id = newChatId();
      setSubject(id, ticket);
      activate(createChat(scope, id));
      patch(projectId, { view: "chat" });
    },
    [nextSwitch, setSubject, activate, createChat, scope, patch, projectId],
  );

  const removeSubject = React.useCallback(async () => {
    const id = slotNow()?.chat.id;
    const previous = id ? subjectsRef.current[id] : null;
    if (!id || !previous) return true;
    setSubject(id, null);
    try {
      const result = await removeChatSubjectAction({ ws: workspaceSlug, projectKey, chatId: id });
      if (result.ok) return true;
    } catch {
      // Falls through to putting the context back.
    }
    setSubject(id, previous);
    return false;
  }, [slotNow, subjectsRef, setSubject, workspaceSlug, projectKey]);

  const panelWasOpen = React.useCallback(() => slotNow()?.panelOpen ?? false, [slotNow]);
  const rememberPanel = React.useCallback((open: boolean) => patch(projectId, { panelOpen: open }), [patch, projectId]);

  return { openForTicket, newChatAbout, removeSubject, panelWasOpen, rememberPanel };
}
