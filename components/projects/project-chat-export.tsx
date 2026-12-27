"use client";

import { useChat } from "@ai-sdk/react";
import { Copy, Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { chatTitle, chatToMarkdown, type ExportMessage, exportFileName } from "@/lib/ai/chat-export";
import { type ProjectChatMessage, useProjectChat } from "./project-chat-provider";

function toExportMessage(message: ProjectChatMessage): ExportMessage {
  return {
    role: message.role,
    text: (message.parts ?? []).map((part) => (part.type === "text" ? part.text : "")).join(""),
    references: message.metadata?.references?.map((ref) => ref.label),
    files: message.metadata?.files?.map((file) => file.name),
  };
}

/** Menu items to copy or download the conversation on screen as Markdown. Built in the browser. */
export function ProjectChatExport() {
  const t = useTranslations("projectChat");
  const tc = useTranslations("common");
  const { chat, view, status: loadStatus, title, assistantName } = useProjectChat();
  const { messages, status } = useChat<ProjectChatMessage>({ chat });
  const busy = status === "submitted" || status === "streaming";
  const disabled = view !== "chat" || loadStatus !== "ready" || busy || messages.length === 0;

  const currentTitle = () => title ?? chatTitle(messages.map(toExportMessage));
  const markdown = () =>
    chatToMarkdown(currentTitle(), messages.map(toExportMessage), {
      you: t("you"),
      assistant: assistantName ?? t("generalTitle"),
      references: t("references"),
      files: t("files"),
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown());
      toast.success(t("copied"));
    } catch {
      toast.error(tc("copyFailed"));
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([markdown()], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFileName(currentTitle());
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuItem disabled={disabled} onSelect={() => void copy()}>
        <Copy aria-hidden="true" /> {t("copyChat")}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={disabled} onSelect={download}>
        <Download aria-hidden="true" /> {t("downloadChat")}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
    </>
  );
}
