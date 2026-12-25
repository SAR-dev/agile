"use client";

import { Bot, Maximize2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ProjectChat } from "./project-chat";

type ProjectChatPanelProps = {
  workspaceSlug: string;
  projectKey: string;
  aiEnabled?: boolean;
  sampleTicketKey?: string | null;
};

export function ProjectChatPanel({ workspaceSlug, projectKey, aiEnabled = false, sampleTicketKey = null }: ProjectChatPanelProps) {
  const t = useTranslations("projectChat");
  const [open, setOpen] = React.useState(false);

  if (!aiEnabled) return null;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="secondary" size="sm">
          <Bot className="size-4" aria-hidden="true" /> {t("askAi")}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full sm:max-w-[30rem]">
        <SheetHeader className="flex flex-row items-center justify-between gap-2 pr-12">
          <SheetTitle className="text-base">{t("title")}</SheetTitle>
          <Button asChild variant="ghost" size="sm">
            <Link href={`/w/${workspaceSlug}/p/${projectKey}/chat`} onClick={() => setOpen(false)}>
              <Maximize2 className="size-4" aria-hidden="true" /> {t("openFullPage")}
            </Link>
          </Button>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-hidden">
          <ProjectChat sampleTicketKey={sampleTicketKey} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
