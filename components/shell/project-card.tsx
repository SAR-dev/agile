"use client";

import { useTranslations } from "next-intl";
import { ProjectIcon } from "@/components/projects/project-icon";
import { Skeleton } from "@/components/ui/skeleton";
import type { ProjectIconData } from "@/lib/projects/icons";
import { type SprintDates, sprintDay } from "@/lib/sprints/day";
import { cn } from "@/lib/utils";

/** One dot per day up to this; longer sprints are scaled down so the row still fits the card. */
const MAX_DOTS = 14;

/** The head of the project sidebar: how far the sprint is. The rail and top bar already name the project. */
export function ProjectCard({
  name,
  current,
  sprint,
}: {
  name: string;
  current?: ProjectIconData;
  /** `undefined` while the project navigation loads, `null` when no sprint is active. */
  sprint?: (SprintDates & { name: string }) | null;
}) {
  const t = useTranslations("nav");
  const progress = sprint ? sprintDay(sprint) : null;
  const dots = progress ? Math.min(progress.total, MAX_DOTS) : 0;
  const today = progress ? Math.ceil((progress.day / progress.total) * dots) - 1 : 0;
  return (
    <>
      {sprint && progress ? (
        <div className="hidden w-full flex-col gap-2 rounded-xl px-3 py-2 side-wide:flex">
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
        </div>
      ) : sprint === undefined ? (
        <Skeleton className="hidden h-9 w-full rounded-xl side-wide:block" />
      ) : (
        <div className="hidden w-full rounded-xl px-2 py-1 text-base font-semibold side-wide:block">{t("project")}</div>
      )}
      {/* Icon strip: the project mark alone. */}
      <div title={name} className="flex size-8 items-center justify-center side-wide:hidden">
        {current ? <ProjectIcon {...current} className="size-5" /> : null}
      </div>
    </>
  );
}
