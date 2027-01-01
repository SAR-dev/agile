"use client";

import { useTranslations } from "next-intl";
import { ProjectIcon } from "@/components/projects/project-icon";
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
  sprint?: (SprintDates & { name: string }) | null;
}) {
  const t = useTranslations("nav");
  const progress = sprint ? sprintDay(sprint) : null;
  const dots = progress ? Math.min(progress.total, MAX_DOTS) : 0;
  const today = progress ? Math.ceil((progress.day / progress.total) * dots) - 1 : 0;
  return (
    <>
      {sprint && progress ? (
        <div className="hidden w-full flex-col gap-2 rounded-xl p-3 side-wide:flex">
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
      ) : null}
      {/* Icon strip: the project mark alone. */}
      <div title={name} className="flex size-8 items-center justify-center side-wide:hidden">
        {current ? <ProjectIcon {...current} className="size-5" /> : null}
      </div>
    </>
  );
}
