"use client";

import { useTranslations } from "next-intl";
import { ProjectIcon } from "@/components/projects/project-icon";
import type { ProjectIconData } from "@/lib/projects/icons";
import { type SprintDates, sprintDay } from "@/lib/sprints/day";
import { cn } from "@/lib/utils";

/** One dot per day up to this; longer sprints are scaled down so the row still fits the card. */
const MAX_DOTS = 14;

/** The head of the project sidebar: the current project's key and icon, and how far its sprint is. */
export function ProjectCard({
  projectKey,
  current,
  sprint,
}: {
  projectKey: string;
  current?: ProjectIconData;
  sprint?: (SprintDates & { name: string }) | null;
}) {
  const t = useTranslations("nav");
  const progress = sprint ? sprintDay(sprint) : null;
  const dots = progress ? Math.min(progress.total, MAX_DOTS) : 0;
  const today = progress ? Math.ceil((progress.day / progress.total) * dots) - 1 : 0;
  return (
    <>
      <div className="hidden w-full flex-col gap-2 rounded-xl bg-card p-3 shadow-sm side-wide:flex">
        <div className="flex w-full items-center gap-2 font-mono text-base font-semibold">
          {current ? <ProjectIcon {...current} className="size-5 shrink-0" /> : null}
          <span className="min-w-0 flex-1 truncate">{projectKey}</span>
        </div>
        {sprint && progress ? (
          <>
            <div aria-hidden="true" className="flex h-3 items-center justify-between">
              {Array.from({ length: dots }, (_, index) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: the dots are identical and never reorder
                  key={index}
                  className={cn("size-2 rounded-full", index <= today ? "bg-primary" : "bg-status-todo-bar", index === today && "h-3")}
                />
              ))}
            </div>
            <div className="truncate text-xs text-muted-foreground">{t("sprintDay", { name: sprint.name, ...progress })}</div>
          </>
        ) : null}
      </div>
      {/* Icon strip: the project mark alone. */}
      <div title={projectKey} className="flex size-8 items-center justify-center side-wide:hidden">
        {current ? <ProjectIcon {...current} className="size-5" /> : null}
      </div>
    </>
  );
}
