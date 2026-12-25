"use client";

import { Bot } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ProjectChat } from "./project-chat";

type ProjectChatPanelProps = {
  workspaceId: string;
  projectKey: string;
  projectId: string;
  aiEnabled?: boolean;
  locale?: "en" | "ja";
};

export function ProjectChatPanel({ workspaceId, projectKey, projectId, aiEnabled = false, locale = "en" }: ProjectChatPanelProps) {
  const t = useTranslations("projectChat");
  const [open, setOpen] = React.useState(false);
  if (!aiEnabled) return null;
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="secondary" size="sm">
          <Bot className="size-4" /> {t("askAi")}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{t("title")}</SheetTitle>
        </SheetHeader>
        <div className="flex-1 overflow-hidden px-4 pb-4">
          <ProjectChat workspaceId={workspaceId} projectKey={projectKey} projectId={projectId} locale={locale} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
