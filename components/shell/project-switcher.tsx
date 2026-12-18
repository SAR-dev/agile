"use client";

import { ChevronsUpDown, Star } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ProjectIcon } from "@/components/projects/project-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type SwitcherProject = { id: string; key: string; name: string; iconKey: string | null; starred: boolean };

/**
 * Sidebar title menu: jump between projects without going back to the projects list.
 * Starred projects come first; every entry opens the project root, which honors the
 * user's Overview/Board landing preference.
 */
export function ProjectSwitcher({
  workspaceSlug,
  currentKey,
  projects,
}: {
  workspaceSlug: string;
  currentKey?: string;
  projects: SwitcherProject[];
}) {
  const t = useTranslations("nav");
  const current = projects.find((project) => project.key === currentKey);
  if (!current) return null;
  const ordered = [...projects.filter((project) => project.starred), ...projects.filter((project) => !project.starred)];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t("switchProject")}
          className="flex h-8 w-full items-center gap-2 rounded-md px-1.5 text-left transition-colors hover:bg-accent"
        >
          <ProjectIcon projectId={current.id} projectKey={current.key} iconKey={current.iconKey} className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-base font-semibold">{current.name}</span>
          <span className="shrink-0 font-mono text-xs font-normal text-muted-foreground">{current.key}</span>
          <ChevronsUpDown aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[220px]">
        <DropdownMenuLabel>{t("switchProject")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {ordered.map((project) => (
          <DropdownMenuItem key={project.id} asChild>
            <Link href={`/w/${workspaceSlug}/p/${project.key}`} className="flex items-center gap-2">
              <ProjectIcon projectId={project.id} projectKey={project.key} iconKey={project.iconKey} className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{project.name}</span>
              {project.starred ? <Star aria-hidden="true" className="size-3 shrink-0 fill-current text-muted-foreground" /> : null}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
