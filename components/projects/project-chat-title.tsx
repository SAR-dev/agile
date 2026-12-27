"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { cn } from "@/lib/utils";
import { CHAT_COLUMN } from "./chat-column";
import { useProjectChat } from "./project-chat-provider";
import { ProjectChatRename } from "./project-chat-rename";

/** The saved chat's name above the conversation, in the panel and on the full page. */
export function ProjectChatTitle() {
  const t = useTranslations("projectChat");
  const { chat, title, status } = useProjectChat();
  const [editingId, setEditingId] = React.useState<string | null>(null);
  if (status !== "ready" || !title) return null;
  return (
    <div className="shrink-0 border-b border-border">
      <div className={cn(CHAT_COLUMN, "flex items-center px-3 py-1.5 sm:px-4")}>
        {editingId === chat.id ? (
          <ProjectChatRename chatId={chat.id} title={title} onDone={() => setEditingId(null)} />
        ) : (
          <button
            type="button"
            className="group flex min-w-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-sm font-medium hover:bg-accent"
            title={t("renameChat")}
            aria-label={t("renameChatNamed", { title })}
            onClick={() => setEditingId(chat.id)}
          >
            <span className="truncate">{title}</span>
            <Pencil className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
