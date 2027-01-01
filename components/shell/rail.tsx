"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ProjectIcon } from "@/components/projects/project-icon";
import type { RailItem } from "@/components/shell/nav-items";
import { NavProgress } from "@/components/shell/nav-progress";
import { UserMenu } from "@/components/shell/user-menu";
import type { ProjectIconData } from "@/lib/projects/icons";
import { cn } from "@/lib/utils";

const TILE =
  "relative flex h-9 w-9 shrink-0 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold text-rail-foreground transition-colors hover:bg-card/70 hover:text-foreground md:h-[54px] md:w-16 [&_svg]:size-5";
const TILE_ACTIVE = "bg-card text-primary shadow-sm hover:bg-card hover:text-primary";
const LABEL = "max-w-full truncate px-1 leading-none max-md:sr-only";

export type RailProject = ProjectIconData & { name: string; href: string; active?: boolean };

/**
 * The rail: one labelled tile per global area, tiles for starred projects (with their short
 * project key), and the account menu at the foot. 76px wide from 768px; 52px on phones.
 * The tile list scrolls when space is tight.
 */
export function Rail({
  items,
  projects = [],
  user,
  signedIn = true,
}: {
  items: RailItem[];
  /** Starred projects, shown after a divider with their short key. */
  projects?: RailProject[];
  user?: { id: string; name: string; email?: string | null; avatarUrl?: string | null };
  signedIn?: boolean;
}) {
  const t = useTranslations("nav");
  return (
    <nav aria-label={t("areas")} className="flex h-full w-[52px] shrink-0 flex-col items-center bg-rail py-2 md:w-[76px]">
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            title={item.label}
            aria-current={item.active ? "page" : undefined}
            className={cn(TILE, item.active && TILE_ACTIVE)}
          >
            <NavProgress />
            <item.icon aria-hidden="true" strokeWidth={1.5} />
            <span className={LABEL}>{item.shortLabel ?? item.label}</span>
          </Link>
        ))}
        {projects.length > 0 ? (
          <>
            <div aria-hidden="true" className="my-1 w-6 shrink-0 border-t border-border" />
            {projects.map((project) => (
              <Link
                key={project.projectId}
                href={project.href}
                title={project.name}
                aria-current={project.active ? "page" : undefined}
                className={cn(TILE, project.active && TILE_ACTIVE)}
              >
                <NavProgress />
                <ProjectIcon
                  projectId={project.projectId}
                  projectKey={project.projectKey}
                  iconKey={project.iconKey}
                  className="size-5 shrink-0"
                />
                <span className={LABEL}>{project.projectKey}</span>
              </Link>
            ))}
          </>
        ) : null}
      </div>
      {signedIn && user ? <UserMenu user={user} /> : null}
    </nav>
  );
}
