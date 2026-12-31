"use client";

import * as React from "react";
import { starredNavAction } from "@/app/actions/project-nav";
import type { SidebarItem } from "@/components/shell/nav-items";
import { PROJECT_ICONS_CHANGED, type ProjectIconData } from "@/lib/projects/icons";

type StarredNav = {
  starred: SidebarItem[];
  icons: ProjectIconData[];
  projects: (ProjectIconData & { name: string; starred: boolean })[];
  names: Record<string, string>;
  /** False until the first answer, so an empty list is not announced while it is still loading. */
  loaded: boolean;
};

const EMPTY: StarredNav = { starred: [], icons: [], projects: [], names: {}, loaded: false };

/**
 * Starred entries and the caller's projects. Loads after the shell paints so a slow action never
 * delays first render, and reloads on `PROJECT_ICONS_CHANGED`. An empty slug means no queries.
 */
export function useStarredNav(slug: string): StarredNav {
  const [nav, setNav] = React.useState<StarredNav>(EMPTY);

  React.useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    const load = () =>
      void starredNavAction({ ws: slug })
        .then((result) => {
          if (cancelled || !result.ok) return;
          const { items, icons, projects, names } = result.data;
          const starred = items.map(({ id, label, href, project }) => ({ id, label, href, project, active: false }));
          setNav({ starred, icons, projects, names, loaded: true });
        })
        .catch(() => undefined);
    load();
    window.addEventListener(PROJECT_ICONS_CHANGED, load);
    return () => {
      cancelled = true;
      window.removeEventListener(PROJECT_ICONS_CHANGED, load);
    };
  }, [slug]);

  return nav;
}
