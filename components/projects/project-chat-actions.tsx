"use client";

import { History, Maximize2, MessageSquare, MoreHorizontal, SquarePen } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ProjectChatExport } from "./project-chat-export";
import { useProjectChat } from "./project-chat-provider";

type Props = {
  /** Set in the side panel; the full screen view is already there. */
  onOpenFullPage?: () => void;
  /** History is listed beside the chat, so the menu does not offer it. */
  historyInView?: boolean;
};

/** The chat's "more options" menu, for the panel header and the full page header. */
export function ProjectChatActions({ onOpenFullPage, historyInView = false }: Props) {
  const t = useTranslations("projectChat");
  const { view, newChat, showHistory, showChat } = useProjectChat();
  const inHistory = view === "history";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moreOptions")} title={t("moreOptions")}>
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={newChat}>
          <SquarePen aria-hidden="true" /> {t("newChat")}
        </DropdownMenuItem>
        {historyInView ? null : (
          <DropdownMenuItem onSelect={inHistory ? showChat : showHistory}>
            {inHistory ? <MessageSquare aria-hidden="true" /> : <History aria-hidden="true" />}
            {inHistory ? t("backToChat") : t("history")}
          </DropdownMenuItem>
        )}
        <ProjectChatExport />
        {onOpenFullPage ? (
          <DropdownMenuItem onSelect={onOpenFullPage}>
            <Maximize2 aria-hidden="true" /> {t("openFullPage")}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
