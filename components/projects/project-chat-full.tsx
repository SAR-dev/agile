"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { ShellFullScreen } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { ProjectChat } from "./project-chat";
import { ProjectChatActions } from "./project-chat-actions";
import { ProjectChatHistory } from "./project-chat-history";
import { useProjectChat } from "./project-chat-provider";
import { useWideScreen } from "./use-wide-screen";

/**
 * The chat over the whole content area: the rail and top bar stay, the sidebar and page are hidden.
 * Not a modal, so the navigation around it stays usable.
 */
export function ProjectChatFull({ sampleTicketKey, onClose }: { sampleTicketKey: string | null; onClose: () => void }) {
  return (
    <ShellFullScreen>
      <FullChat sampleTicketKey={sampleTicketKey} onClose={onClose} />
    </ShellFullScreen>
  );
}

/** The `/chat` address: the same view, and closing it goes to the board. */
export function ProjectChatFullRoute({ sampleTicketKey, boardHref }: { sampleTicketKey: string | null; boardHref: string }) {
  const router = useRouter();
  return <ProjectChatFull sampleTicketKey={sampleTicketKey} onClose={() => router.push(boardHref)} />;
}

function FullChat({ sampleTicketKey, onClose }: { sampleTicketKey: string | null; onClose: () => void }) {
  const t = useTranslations("projectChat");
  const wide = useWideScreen();
  const { finishedCount, refreshHistory, projectKey } = useProjectChat();
  const title = projectKey ? t("title") : t("generalTitle");
  const root = React.useRef<HTMLElement>(null);

  React.useEffect(() => root.current?.focus(), []);

  // A finished reply may have saved a new chat or moved one to the top.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `finishedCount` is the trigger
  React.useEffect(() => {
    if (wide) refreshHistory();
  }, [wide, finishedCount, refreshHistory]);

  return (
    <section
      ref={root}
      tabIndex={-1}
      aria-label={title}
      onKeyDown={(event) => {
        // Menus, inline fields and the @ picker claim Escape first.
        const target = event.target as HTMLElement;
        if (event.key === "Escape" && !event.defaultPrevented && !target.dataset.pickerOpen) onClose();
      }}
      className="flex min-h-0 min-w-0 flex-1 bg-card outline-none"
    >
      {wide ? (
        <div className="w-[280px] shrink-0 border-r border-border bg-sidebar">
          <ProjectChatHistory aside />
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
          <h1 className="min-w-0 truncate text-sm font-semibold">{title}</h1>
          <div className="flex shrink-0 items-center gap-1">
            <ProjectChatActions historyInView={wide} />
            <Button type="button" variant="ghost" size="icon-sm" aria-label={t("closePanel")} title={t("closePanel")} onClick={onClose}>
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="mx-auto min-h-0 w-full max-w-3xl flex-1">
          <ProjectChat sampleTicketKey={sampleTicketKey} historyInView={wide} />
        </div>
      </div>
    </section>
  );
}
