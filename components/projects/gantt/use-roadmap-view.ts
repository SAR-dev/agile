"use client";

import * as React from "react";
import { ROADMAP_ZOOMS, type Zoom } from "./gantt-model";

export type RoadmapView = { zoom: Zoom; collapsed: ReadonlySet<string> };

const DEFAULT_VIEW: RoadmapView = { zoom: "month", collapsed: new Set() };

/** Read a stored view; anything unreadable falls back to the default, field by field. */
export function parseRoadmapView(raw: string | null): RoadmapView {
  try {
    const stored = JSON.parse(raw ?? "null") as { zoom?: unknown; collapsed?: unknown } | null;
    return {
      zoom: ROADMAP_ZOOMS.find((zoom) => zoom === stored?.zoom) ?? DEFAULT_VIEW.zoom,
      collapsed: new Set(Array.isArray(stored?.collapsed) ? stored.collapsed.filter((id): id is string => typeof id === "string") : []),
    };
  } catch {
    return DEFAULT_VIEW;
  }
}

/**
 * Zoom and collapsed rows, remembered in this browser per project. Like the
 * panel width, the stored view is applied after mount so server HTML matches.
 */
export function useRoadmapView(storageKey: string) {
  const [view, setView] = React.useState<RoadmapView>(DEFAULT_VIEW);

  React.useEffect(() => {
    try {
      setView(parseRoadmapView(window.localStorage.getItem(storageKey)));
    } catch {
      // Storage can be blocked; the default view still works.
    }
  }, [storageKey]);

  const update = React.useCallback(
    (change: (current: RoadmapView) => RoadmapView) => {
      setView((current) => {
        const next = change(current);
        try {
          window.localStorage.setItem(storageKey, JSON.stringify({ zoom: next.zoom, collapsed: [...next.collapsed] }));
        } catch {
          // The view then lasts for this visit only.
        }
        return next;
      });
    },
    [storageKey],
  );

  const setZoom = React.useCallback((zoom: Zoom) => update((current) => ({ ...current, zoom })), [update]);
  const setCollapsed = React.useCallback(
    (change: (current: ReadonlySet<string>) => ReadonlySet<string>) =>
      update((current) => ({ ...current, collapsed: change(current.collapsed) })),
    [update],
  );

  return { ...view, setZoom, setCollapsed };
}
