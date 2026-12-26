"use client";

import { Cat, Maximize2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { chatSampleTicketAction } from "@/app/actions/project-chat";
import { ShellTopbarSlot } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip } from "@/components/ui/tooltip";
import { ProjectChat } from "./project-chat";
import { ProjectChatActions } from "./project-chat-actions";

type ProjectChatPanelProps = {
  workspaceSlug: string;
  projectKey: string;
};

export function ProjectChatPanel({ workspaceSlug, projectKey }: ProjectChatPanelProps) {
  const t = useTranslations("projectChat");
  const pathname = usePathname();
  // Tied to the page it was opened on: the panel now outlives navigation, so it closes when the path changes.
  const [openPath, setOpenPath] = React.useState<string | null>(null);
  if (openPath !== null && openPath !== pathname) setOpenPath(null);
  const chatPath = `/w/${workspaceSlug}/p/${projectKey}/chat`;
  const [sampleTicketKey, setSampleTicketKey] = React.useState<string | null>(null);
  const isOpen = openPath === pathname;

  // Looked up only once the panel is opened. A failure keeps the generic suggestion.
  React.useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void chatSampleTicketAction({ ws: workspaceSlug, projectKey })
      .then((result) => {
        if (!cancelled && result.ok) setSampleTicketKey(result.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isOpen, workspaceSlug, projectKey]);

  // The full-page view already is the chat.
  if (pathname === chatPath) return null;

  return (
    <ShellTopbarSlot>
      <Sheet open={isOpen} onOpenChange={(next) => setOpenPath(next ? pathname : null)}>
        <Tooltip label={t("askAi")}>
          <SheetTrigger asChild>
            <Button type="button" variant="secondary" size="icon" aria-label={t("askAi")} className="ask-ai-button">
              <Cat className="ask-ai-cat size-4" aria-hidden="true" />
            </Button>
          </SheetTrigger>
        </Tooltip>
        <SheetContent
          onEscapeKeyDown={(event) => {
            if ((event.target as HTMLElement | null)?.dataset.pickerOpen) event.preventDefault();
          }}
          side="right"
          className="w-full sm:max-w-[30rem]"
        >
          <SheetHeader className="flex flex-row items-center justify-between gap-2 pr-12">
            <SheetTitle className="min-w-0 truncate text-base">{t("title")}</SheetTitle>
            <div className="flex shrink-0 items-center gap-1">
              <ProjectChatActions />
              <Button asChild variant="ghost" size="sm">
                <Link href={chatPath} onClick={() => setOpenPath(null)}>
                  <Maximize2 className="size-4" aria-hidden="true" /> <span className="sr-only sm:not-sr-only">{t("openFullPage")}</span>
                </Link>
              </Button>
            </div>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-hidden">
            <ProjectChat sampleTicketKey={sampleTicketKey} />
          </div>
        </SheetContent>
      </Sheet>
    </ShellTopbarSlot>
  );
}
