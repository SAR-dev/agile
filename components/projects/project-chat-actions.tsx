"use client";

import { History, SquarePen } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { ProjectChatExport } from "./project-chat-export";
import { useProjectChat } from "./project-chat-provider";

/** New chat, export and History, for the panel header and the full page header. */
export function ProjectChatActions() {
  const t = useTranslations("projectChat");
  const { view, newChat, showHistory, showChat } = useProjectChat();
  const inHistory = view === "history";
  return (
    <div className="flex items-center gap-1">
      <Tooltip label={t("newChat")}>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("newChat")} onClick={newChat}>
          <SquarePen className="size-4" aria-hidden="true" />
        </Button>
      </Tooltip>
      <ProjectChatExport />
      <Tooltip label={t("history")}>
        <Button
          type="button"
          variant={inHistory ? "subtle" : "ghost"}
          size="icon-sm"
          aria-label={t("history")}
          aria-pressed={inHistory}
          onClick={inHistory ? showChat : showHistory}
        >
          <History className="size-4" aria-hidden="true" />
        </Button>
      </Tooltip>
    </div>
  );
}
