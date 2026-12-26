"use client";

import { History, Maximize2, MessageSquare, MoreHorizontal, SquarePen } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ProjectChatExport } from "./project-chat-export";
import { useProjectChat } from "./project-chat-provider";

type Props = {
  /** Set in the side panel; the full page is already there. */
  fullPageHref?: string;
  onOpenFullPage?: () => void;
};

/** The chat's "more options" menu, for the panel header and the full page header. */
export function ProjectChatActions({ fullPageHref, onOpenFullPage }: Props) {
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
        <DropdownMenuItem onSelect={inHistory ? showChat : showHistory}>
          {inHistory ? <MessageSquare aria-hidden="true" /> : <History aria-hidden="true" />}
          {inHistory ? t("backToChat") : t("history")}
        </DropdownMenuItem>
        <ProjectChatExport />
        {fullPageHref ? (
          <DropdownMenuItem asChild>
            <Link href={fullPageHref} onClick={onOpenFullPage}>
              <Maximize2 aria-hidden="true" /> {t("openFullPage")}
            </Link>
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
