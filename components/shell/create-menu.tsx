"use client";

import { CalendarDays, CircleDot, FileText, Plus, Repeat } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createSprintAction } from "@/app/actions/sprints";
import type { SprintFormData } from "@/components/board/start-sprint-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { openCreate } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";

// Loaded on first use so the forms stay out of the shell chunk.
const StartSprintDialog = dynamic(() => import("@/components/board/start-sprint-dialog").then((m) => m.StartSprintDialog), { ssr: false });
const CreatePageDialog = dynamic(() => import("@/components/shell/create-page-dialog").then((m) => m.CreatePageDialog), { ssr: false });

type Props = {
  workspaceId: string;
  workspaceSlug: string;
  /** The project in view. A sprint belongs to a project, so without one it is not offered. */
  projectKey?: string | null;
  compact?: boolean;
};

/** Top-bar `Create`: pick what to make, then fill in that thing's own form. */
export function CreateMenu({ workspaceId, workspaceSlug, projectKey, compact = false }: Props) {
  const router = useRouter();
  const t = useTranslations("createMenu");
  const [dialog, setDialog] = React.useState<"page" | "sprint" | null>(null);
  const terr = useTranslations("errors");
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  const createSprint = async (data: SprintFormData) => {
    if (!projectKey) return { ok: false };
    try {
      const result = await createSprintAction({ workspaceId, projectKey, ...data });
      if (!result.ok) {
        if (!result.error.fields) toast.error(result.error.message);
        return { ok: false, fields: result.error.fields };
      }
      toast.success(t("sprintCreated", { name: result.data.name }));
      router.refresh();
      return { ok: true };
    } catch {
      toast.error(terr("unexpected"));
      return { ok: false };
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button aria-label={t("create")} className={cn("max-sm:size-8 max-sm:px-0", compact && "max-lg:size-8 max-lg:px-0")}>
            <Plus className="size-4" aria-hidden="true" />
            <span className={cn("max-sm:sr-only", compact && "max-lg:sr-only")}>{t("create")}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44" onCloseAutoFocus={(event) => event.preventDefault()}>
          <DropdownMenuItem onSelect={() => openCreate()}>
            <CircleDot aria-hidden="true" /> {t("ticket")}
            <DropdownMenuShortcut>{t("shortcut")}</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("page")}>
            <FileText aria-hidden="true" /> {t("page")}
          </DropdownMenuItem>
          {projectKey ? (
            <DropdownMenuItem onSelect={() => setDialog("sprint")}>
              <Repeat aria-hidden="true" /> {t("sprint", { key: projectKey })}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem asChild>
            <Link href={`/w/${workspaceSlug}/meetings/new${projectKey ? `?project=${projectKey}` : ""}`}>
              <CalendarDays aria-hidden="true" /> {t("meeting")}
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog === "page" ? <CreatePageDialog workspaceId={workspaceId} workspaceSlug={workspaceSlug} open onOpenChange={close} /> : null}
      {dialog === "sprint" ? (
        <StartSprintDialog open onOpenChange={close} trigger={null} title={t("sprintTitle")} onStart={createSprint} />
      ) : null}
    </>
  );
}
