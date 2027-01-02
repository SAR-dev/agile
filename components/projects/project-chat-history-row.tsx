"use client";

import { MoreHorizontal, Pencil, Pin, PinOff, SmilePlus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CHAT_RETENTION_DAYS } from "@/lib/ai/chat-limits";
import { formatDateTime } from "@/lib/format/date";
import { ProjectChatEmojiGrid } from "./project-chat-emoji";
import { type ChatChangeResult, type ProjectChatSummary, useProjectChat } from "./project-chat-provider";
import { ProjectChatRename } from "./project-chat-rename";

type Props = {
  item: ProjectChatSummary;
  /** Called once the row is gone, so focus can stay in the list. */
  onDeleted: () => void;
  /** Reports a failed change, or null to clear the message. */
  onError: (message: string | null) => void;
};

/** One saved chat in History, with its menu. */
export function ProjectChatHistoryRow({ item, onDeleted, onError }: Props) {
  const t = useTranslations("projectChat");
  const tc = useTranslations("common");
  const { chat, history, locale, openChat, deleteChat, setPinned, moveChat, setChatEmoji } = useProjectChat();
  const busy = chat.status === "submitted" || chat.status === "streaming";
  const [mode, setMode] = React.useState<"view" | "rename" | "delete" | "unpin" | "emoji">("view");
  const [deleting, setDeleting] = React.useState(false);
  // A menu action that swaps the row out must not have focus pulled back to the old menu button.
  const keepFocusRef = React.useRef(false);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const report = async (change: Promise<ChatChangeResult>, fallback: string) => {
    onError(null);
    const result = await change;
    if (!result.ok) onError(result.message ?? fallback);
  };

  const onDelete = async () => {
    setDeleting(true);
    onError(null);
    const deleted = await deleteChat(item.id);
    setDeleting(false);
    if (deleted) onDeleted();
    else onError(t("deleteError"));
  };

  const changePin = (pinned: boolean) => {
    setMode("view");
    void report(setPinned(item.id, pinned), t("pinError"));
  };

  /** An old chat loses its protection when unpinned, so that is confirmed first. */
  const unpin = () => {
    if (Date.now() - item.updatedAt.getTime() > CHAT_RETENTION_DAYS * 86_400_000) setMode("unpin");
    else changePin(false);
  };

  const choose = (next: "rename" | "emoji") => {
    keepFocusRef.current = true;
    setMode(next);
  };

  if (mode === "rename") {
    return (
      <li className="px-1 py-1">
        <ProjectChatRename chatId={item.id} title={item.title} onDone={() => setMode("view")} />
      </li>
    );
  }
  if (mode === "emoji") {
    return (
      <li className="flex flex-col gap-2 rounded-md border border-border p-2">
        <span className="truncate text-xs">{item.title}</span>
        <ProjectChatEmojiGrid
          value={item.emoji}
          onSelect={(emoji) => {
            setMode("view");
            void report(setChatEmoji(item.id, emoji), t("chatUpdateError"));
          }}
        />
        <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setMode("view")}>
          {tc("cancel")}
        </Button>
      </li>
    );
  }
  if (mode === "delete" || mode === "unpin") {
    return (
      <li className="flex flex-wrap items-center gap-2 rounded-md bg-muted px-2 py-1.5">
        <span className="min-w-0 basis-full text-xs">
          {mode === "delete" ? t("deleteConfirm") : t("unpinConfirm", { days: CHAT_RETENTION_DAYS })}
        </span>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={deleting}
          onClick={mode === "delete" ? () => void onDelete() : () => changePin(false)}
        >
          {mode === "delete" ? t("delete") : t("unpin")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setMode("view")}>
          {tc("cancel")}
        </Button>
      </li>
    );
  }

  return (
    <li
      data-selected={item.id === chat.id ? "true" : undefined}
      className="group/row relative rounded-md data-[selected=true]:bg-primary-subtle data-[selected=true]:ring-1 data-[selected=true]:ring-primary/30"
    >
      <button
        type="button"
        className="w-full min-w-0 rounded-md py-1.5 pr-8 pl-2 text-left group-hover/row:bg-accent aria-[current=true]:font-semibold aria-[current=true]:text-primary-strong"
        aria-current={item.id === chat.id ? "true" : undefined}
        // The project and date are one hover away, so each row stays on one line.
        title={[
          item.title,
          item.label === undefined ? null : (item.label ?? t("noProject")),
          formatDateTime(item.updatedAt.toISOString(), locale, timeZone),
        ]
          .filter(Boolean)
          .join(" · ")}
        onClick={() => openChat(item.id)}
      >
        <span className="block truncate text-sm">
          {item.emoji ? <span className="mr-1">{item.emoji}</span> : null}
          {item.title}
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute top-1/2 right-1 size-6 -translate-y-1/2 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
            aria-label={t("chatOptions", { title: item.title })}
          >
            <MoreHorizontal className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="max-h-(--radix-dropdown-menu-content-available-height) max-w-64 overflow-y-auto"
          onCloseAutoFocus={(event) => {
            if (keepFocusRef.current) event.preventDefault();
            keepFocusRef.current = false;
          }}
        >
          <DropdownMenuItem onSelect={() => choose("rename")}>
            <Pencil aria-hidden="true" /> {t("rename")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => (item.pinnedAt ? unpin() : changePin(true))}>
            {item.pinnedAt ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
            {item.pinnedAt ? t("unpin") : t("pin")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => choose("emoji")}>
            <SmilePlus aria-hidden="true" /> {t("setEmoji")}
          </DropdownMenuItem>
          {history.folders.length > 0 ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{t("moveToFolder")}</DropdownMenuLabel>
              {[{ id: null, name: t("noFolder"), emoji: null }, ...history.folders].map((folder) => (
                <DropdownMenuCheckboxItem
                  key={folder.id ?? "none"}
                  checked={item.folderId === folder.id}
                  onSelect={() => {
                    if (item.folderId !== folder.id) void report(moveChat(item.id, folder.id), t("chatUpdateError"));
                  }}
                >
                  {folder.emoji ? <span aria-hidden="true">{folder.emoji}</span> : null}
                  <span className="truncate">{folder.name}</span>
                </DropdownMenuCheckboxItem>
              ))}
            </>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            // A reply still arriving would save the chat again.
            disabled={busy && item.id === chat.id}
            onSelect={() => setMode("delete")}
          >
            <Trash2 aria-hidden="true" /> {t("delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
