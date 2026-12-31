"use client";

import { Cat, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { ProjectChat } from "@/components/projects/project-chat";
import { ProjectChatActions } from "@/components/projects/project-chat-actions";
import { useProjectChat } from "@/components/projects/project-chat-provider";
import { ChatPageSubjectContext } from "@/components/projects/project-chat-subject";
import { ProjectChatTitle } from "@/components/projects/project-chat-title";
import { Button } from "@/components/ui/button";
import type { ChatSubject } from "@/lib/ai/reference-types";
import { cn } from "@/lib/utils";

/** Ask AI in the ticket side panel, which covers the page and so its docked chat. */
export function TicketSheetAskAi({
  ticket,
  open,
  onOpenChange,
}: {
  ticket: ChatSubject;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("projectChat");
  const { openAbout, assistantName } = useProjectChat();
  const label = assistantName ? t("askNamed", { name: assistantName }) : t("askAi");
  return (
    <Button
      type="button"
      variant={open ? "subtle" : "secondary"}
      size="icon-sm"
      aria-label={label}
      title={label}
      aria-expanded={open}
      className="ask-ai-button ml-auto"
      onClick={() => {
        if (!open) openAbout(ticket);
        onOpenChange(!open);
      }}
    >
      <Cat className="ask-ai-cat size-4" aria-hidden="true" />
    </Button>
  );
}

/** The chat column inside the side panel. On a narrow screen, or with `fill`, it takes the ticket's place. */
export function TicketSheetChat({ ticket, onClose, fill = false }: { ticket: ChatSubject; onClose: () => void; fill?: boolean }) {
  const t = useTranslations("projectChat");
  const { assistantName, projectKey } = useProjectChat();
  const title = assistantName ?? t("generalTitle");
  return (
    <aside
      aria-label={title}
      className={cn("flex min-h-0 w-full flex-col border-border bg-card", !fill && "md:w-96 md:shrink-0 md:border-l")}
    >
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <ProjectChatTitle heading="h3" />
        <div className="flex shrink-0 items-center gap-1">
          {projectKey ? <span className="font-mono text-xs text-muted-foreground">{projectKey}</span> : null}
          <ProjectChatActions quick />
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t("closePanel")} title={t("closePanel")} onClick={onClose}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <ChatPageSubjectContext.Provider value={ticket}>
          <ProjectChat />
        </ChatPageSubjectContext.Provider>
      </div>
    </aside>
  );
}
