"use client";

import { ArrowLeft, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format/date";
import { useProjectChat } from "./project-chat-provider";

/** The person's saved chats in this project, newest first. Only rendered in the browser. */
export function ProjectChatHistory() {
  const t = useTranslations("projectChat");
  const tc = useTranslations("common");
  const { chat, history, locale, openChat, deleteChat, showHistory, showChat } = useProjectChat();
  const busy = chat.status === "submitted" || chat.status === "streaming";
  const [confirmId, setConfirmId] = React.useState<string | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  const backRef = React.useRef<HTMLButtonElement>(null);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const onDelete = async (chatId: string) => {
    setDeletingId(chatId);
    setFailed(false);
    const deleted = await deleteChat(chatId);
    setDeletingId(null);
    if (!deleted) {
      setFailed(true);
      return;
    }
    setConfirmId(null);
    // The focused row is gone; keep keyboard users inside the list.
    backRef.current?.focus();
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2 sm:px-4">
        <Button
          ref={backRef}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("backToChat")}
          title={t("backToChat")}
          onClick={showChat}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </Button>
        <h2 className="text-sm font-semibold">{t("history")}</h2>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2 sm:px-4">
        {failed ? (
          <p role="alert" className="py-2 text-xs text-destructive">
            {t("deleteError")}
          </p>
        ) : null}
        {history.status === "error" ? (
          <div role="alert" className="flex flex-col items-start gap-2 py-3">
            <p className="text-sm">{t("historyError")}</p>
            <Button type="button" variant="secondary" size="sm" onClick={showHistory}>
              {t("retry")}
            </Button>
          </div>
        ) : history.status === "loading" && history.chats.length === 0 ? (
          <div aria-busy="true" className="flex flex-col gap-2 py-1">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : history.chats.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">{t("historyEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {history.chats.map((item) => (
              <li key={item.id}>
                {confirmId === item.id ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted px-2 py-1.5">
                    <span className="min-w-0 basis-full text-xs sm:flex-1 sm:basis-0">{t("deleteConfirm")}</span>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={deletingId === item.id}
                      onClick={() => void onDelete(item.id)}
                    >
                      {t("delete")}
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmId(null)}>
                      {tc("cancel")}
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="min-w-0 flex-1 rounded-md px-2 py-1.5 text-left hover:bg-accent aria-[current=true]:bg-primary-subtle"
                      aria-current={item.id === chat.id ? "true" : undefined}
                      onClick={() => openChat(item.id)}
                    >
                      <span className="block truncate text-sm">{item.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {formatDateTime(item.updatedAt.toISOString(), locale, timeZone)}
                      </span>
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("deleteChatNamed", { title: item.title })}
                      title={t("deleteChat")}
                      // A reply still arriving would save the chat again.
                      disabled={busy && item.id === chat.id}
                      onClick={() => {
                        setFailed(false);
                        setConfirmId(item.id);
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
