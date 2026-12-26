"use client";

import { useChat } from "@ai-sdk/react";
import { Copy, Download, FileDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { chatTitle, chatToMarkdown, type ExportMessage, exportFileName } from "@/lib/ai/chat-export";
import { type ProjectChatMessage, useProjectChat } from "./project-chat-provider";

function toExportMessage(message: ProjectChatMessage): ExportMessage {
  return {
    role: message.role,
    text: (message.parts ?? []).map((part) => (part.type === "text" ? part.text : "")).join(""),
    references: message.metadata?.references?.map((ref) => ref.label),
  };
}

/** Copy or download the conversation on screen as Markdown. Built in the browser. */
export function ProjectChatExport() {
  const t = useTranslations("projectChat");
  const tc = useTranslations("common");
  const { chat, view, status: loadStatus, title } = useProjectChat();
  const { messages, status } = useChat<ProjectChatMessage>({ chat });
  const busy = status === "submitted" || status === "streaming";
  const disabled = view !== "chat" || loadStatus !== "ready" || busy || messages.length === 0;

  const currentTitle = () => title ?? chatTitle(messages.map(toExportMessage));
  const markdown = () =>
    chatToMarkdown(currentTitle(), messages.map(toExportMessage), {
      you: t("you"),
      assistant: t("assistant"),
      references: t("references"),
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
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("exportChat")} title={t("exportChat")} disabled={disabled}>
          <FileDown className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => void copy()}>
          <Copy aria-hidden="true" /> {t("copyChat")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={download}>
          <Download aria-hidden="true" /> {t("downloadChat")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
