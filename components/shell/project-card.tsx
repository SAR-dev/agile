"use client";

import { Check, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ProjectIcon } from "@/components/projects/project-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ProjectIconData } from "@/lib/projects/icons";
import { type SprintDates, sprintDay } from "@/lib/sprints/day";
import { cn } from "@/lib/utils";

/** One dot per day up to this; longer sprints are scaled down so the row still fits the card. */
const MAX_DOTS = 14;

/** The head of the project sidebar: which project this is (and a way to another), and how far its sprint is. */
export function ProjectCard({
  name,
  current,
  projects,
  workspaceSlug,
  sprint,
}: {
  name: string;
  current?: ProjectIconData;
  projects: (ProjectIconData & { name: string })[];
  workspaceSlug: string;
  sprint?: (SprintDates & { name: string }) | null;
}) {
  const t = useTranslations("nav");
  const progress = sprint ? sprintDay(sprint) : null;
  const dots = progress ? Math.min(progress.total, MAX_DOTS) : 0;
  const today = progress ? Math.ceil((progress.day / progress.total) * dots) - 1 : 0;
  return (
    <>
      <div className="hidden w-full flex-col gap-2 rounded-xl bg-card p-3 shadow-sm side-wide:flex">
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`${t("switchProject")}: ${name}`}
            className="flex w-full items-center gap-2 rounded-md text-left text-base font-semibold"
          >
            {current ? <ProjectIcon {...current} className="size-5 shrink-0" /> : null}
            <span className="min-w-0 flex-1 truncate">{name}</span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-80 w-56 overflow-y-auto">
            {projects.map((project) => (
              <DropdownMenuItem key={project.projectId} asChild>
                <Link href={`/w/${workspaceSlug}/p/${project.projectKey}/board`}>
                  <ProjectIcon {...project} className="size-4" />
                  <span className="min-w-0 flex-1 truncate">{project.name}</span>
                  {project.projectId === current?.projectId ? <Check aria-hidden="true" /> : null}
                </Link>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href={`/w/${workspaceSlug}/projects`}>{t("allProjects")}</Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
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
      <div title={name} className="flex size-8 items-center justify-center side-wide:hidden">
        {current ? <ProjectIcon {...current} className="size-5" /> : null}
      </div>
    </>
  );
}
