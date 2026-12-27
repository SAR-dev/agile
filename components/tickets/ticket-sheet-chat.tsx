"use client";

import { Cat, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { ProjectChat } from "@/components/projects/project-chat";
import { ProjectChatActions } from "@/components/projects/project-chat-actions";
import { useProjectChat } from "@/components/projects/project-chat-provider";
import { ChatPageTicketContext } from "@/components/projects/project-chat-subject";
import { Button } from "@/components/ui/button";
import type { ChatSubject } from "@/lib/ai/reference-types";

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
  const { openForTicket } = useProjectChat();
  return (
    <Button
      type="button"
      variant={open ? "subtle" : "secondary"}
      size="icon-sm"
      aria-label={t("askAi")}
      title={t("askAi")}
      aria-expanded={open}
      className="ask-ai-button ml-auto"
      onClick={() => {
        if (!open) openForTicket(ticket);
        onOpenChange(!open);
      }}
    >
      <Cat className="ask-ai-cat size-4" aria-hidden="true" />
    </Button>
  );
}

/** The chat column inside the side panel. On a narrow screen it takes the ticket's place. */
export function TicketSheetChat({ ticket, onClose }: { ticket: ChatSubject; onClose: () => void }) {
  const t = useTranslations("projectChat");
  return (
    <aside aria-label={t("title")} className="flex min-h-0 w-full flex-col border-border bg-card md:w-96 md:shrink-0 md:border-l">
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <h3 className="min-w-0 truncate text-sm font-semibold">{t("title")}</h3>
        <div className="flex shrink-0 items-center gap-1">
          <ProjectChatActions />
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t("closePanel")} title={t("closePanel")} onClick={onClose}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <ChatPageTicketContext.Provider value={ticket}>
          <ProjectChat />
        </ChatPageTicketContext.Provider>
      </div>
    </aside>
  );
}
