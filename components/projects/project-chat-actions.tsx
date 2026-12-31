"use client";

import { useChat } from "@ai-sdk/react";
import { History, Maximize2, MessageSquare, MoreHorizontal, SquarePen, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ProjectChatExport } from "./project-chat-export";
import { type ProjectChatMessage, useProjectChat } from "./project-chat-provider";

type Props = {
  /** Set in the side panel; the full screen view is already there. */
  onOpenFullPage?: () => void;
  /** History is listed beside the chat, so the menu does not offer it. */
  historyInView?: boolean;
  /** Show "New chat" and "History" as buttons of their own, for the narrow header. */
  quick?: boolean;
};

/** The chat's "more options" menu, for the panel header and the full page header. */
export function ProjectChatActions({ onOpenFullPage, historyInView = false, quick = false }: Props) {
  const t = useTranslations("projectChat");
  const tc = useTranslations("common");
  const { chat, view, status: loadStatus, newChat, showHistory, showChat, deleteChat } = useProjectChat();
  const { messages, status } = useChat<ProjectChatMessage>({ chat });
  // A reply still arriving would save the chat again.
  const busy = status === "submitted" || status === "streaming";
  const deletable = view === "chat" && loadStatus === "ready" && messages.length > 0 && !busy;
  const [confirming, setConfirming] = React.useState(false);
  const inHistory = view === "history";
  const historyLabel = inHistory ? t("backToChat") : t("history");
  const HistoryIcon = inHistory ? MessageSquare : History;
  const onDelete = async () => {
    if (!(await deleteChat(chat.id))) toast.error(t("deleteError"));
  };
  return (
    <>
      {quick ? (
        <>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t("newChat")} title={t("newChat")} onClick={newChat}>
            <SquarePen className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={historyLabel}
            title={historyLabel}
            onClick={inHistory ? showChat : showHistory}
          >
            <HistoryIcon className="size-4" aria-hidden="true" />
          </Button>
        </>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moreOptions")} title={t("moreOptions")}>
            <MoreHorizontal className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {quick ? null : (
            <DropdownMenuItem onSelect={newChat}>
              <SquarePen aria-hidden="true" /> {t("newChat")}
            </DropdownMenuItem>
          )}
          {quick || historyInView ? null : (
            <DropdownMenuItem onSelect={inHistory ? showChat : showHistory}>
              <HistoryIcon aria-hidden="true" /> {historyLabel}
            </DropdownMenuItem>
          )}
          <ProjectChatExport />
          {onOpenFullPage ? (
            <DropdownMenuItem onSelect={onOpenFullPage}>
              <Maximize2 aria-hidden="true" /> {t("openFullPage")}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem variant="destructive" disabled={!deletable} onSelect={() => setConfirming(true)}>
            <Trash2 aria-hidden="true" /> {t("deleteChat")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent aria-describedby={undefined}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteConfirm")}</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void onDelete()}>{t("delete")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
