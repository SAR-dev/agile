"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { useProjectChat } from "./project-chat-provider";
import { ProjectChatRename } from "./project-chat-rename";

/** The chat's name in the header row, beside the project. A saved chat's name can be changed here. */
export function ProjectChatTitle({ heading: Heading = "h2" }: { heading?: "h1" | "h2" | "h3" }) {
  const t = useTranslations("projectChat");
  const { chat, title, status, view } = useProjectChat();
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const saved = status === "ready" ? title : null;
  // The list below is every saved chat, so one chat's name would mislead.
  if (view === "history") return <Heading className="min-w-0 flex-1 truncate px-1 text-sm font-semibold">{t("history")}</Heading>;
  if (saved && editingId === chat.id) {
    return (
      <div className="min-w-0 flex-1">
        <ProjectChatRename chatId={chat.id} title={saved} onDone={() => setEditingId(null)} />
      </div>
    );
  }
  return (
    <Heading className="min-w-0 flex-1 truncate text-sm font-semibold">
      {saved ? (
        <button
          type="button"
          className="group flex max-w-full items-center gap-1.5 rounded-md px-1 py-0.5 hover:bg-accent"
          title={t("renameChat")}
          aria-label={t("renameChatNamed", { title: saved })}
          onClick={() => setEditingId(chat.id)}
        >
          <span className="truncate">{saved}</span>
          <Pencil
            className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden="true"
          />
        </button>
      ) : (
        <span className="px-1">{t("newChat")}</span>
      )}
    </Heading>
  );
}
