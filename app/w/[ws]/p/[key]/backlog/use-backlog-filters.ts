"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { boardViewParams, parseBoardViewParams } from "@/lib/issues/saved-view-params";
import { paramValues, toSearchParams } from "@/lib/search-params";
import type { BacklogFilters, SavedView } from "./backlog-types";

type Options = {
  initialFilters: BacklogFilters;
  initialEpic: string | null;
  selectedKey: string | null;
  savedViews: SavedView[];
};

/**
 * Filter, epic and saved-view selection state, mirrored into the URL.
 * Typing in the search box is debounced; everything else replaces immediately.
 */
export function useBacklogFilters({ initialFilters, initialEpic, selectedKey, savedViews }: Options) {
  const router = useRouter();
  const pathname = usePathname();
  const [filters, setFilters] = useState<BacklogFilters>(initialFilters);
  const [epic, setEpic] = useState(initialEpic ?? "");
  const [activeViewId, setActiveViewId] = useState<string | undefined>(undefined);
  const urlTimer = useRef<number | undefined>(undefined);

  useEffect(() => setFilters(initialFilters), [initialFilters]);
  useEffect(() => setEpic(initialEpic ?? ""), [initialEpic]);
  useEffect(() => () => window.clearTimeout(urlTimer.current), []);

  const urlFor = (nextFilters: BacklogFilters, nextEpic: string) => {
    const params = toSearchParams(
      boardViewParams({
        scope: "all",
        q: nextFilters.q,
        assigneeIds: paramValues(nextFilters.assigneeId),
        labels: paramValues(nextFilters.label),
        types: paramValues(nextFilters.type),
        epics: paramValues(nextEpic),
        mine: nextFilters.mine,
        blocked: nextFilters.blocked,
        groupBy: "none",
      }),
    );
    if (selectedKey) params.set("selected", selectedKey);
    const search = params.toString();
    return search ? `${pathname}?${search}` : pathname;
  };
  const commitFilters = (next: BacklogFilters, nextEpic: string = epic, debounce = false) => {
    setFilters(next);
    setEpic(nextEpic);
    setActiveViewId(undefined);
    window.clearTimeout(urlTimer.current);
    urlTimer.current = window.setTimeout(() => router.replace(urlFor(next, nextEpic), { scroll: false }), debounce ? 300 : 0);
  };
  const onFiltersChange = (patch: Partial<BacklogFilters>) => {
    const onlyQuery = Object.keys(patch).length === 1 && "q" in patch;
    commitFilters({ ...filters, ...patch }, epic, onlyQuery);
  };
  const setEpicAndSync = (nextEpic: string) => commitFilters(filters, nextEpic);

  const applySavedView = (id: string) => {
    const view = savedViews.find((entry) => entry.id === id);
    if (!view) return;
    const decoded = parseBoardViewParams(view.params, false);
    const next: BacklogFilters = {
      q: decoded.q,
      // The backlog's filters are single-choice: a multi-value view applies its first value.
      assigneeId: decoded.assigneeIds[0] ?? "",
      label: decoded.labels[0] ?? "",
      type: decoded.types[0] ?? "",
      mine: decoded.mine,
      blocked: decoded.blocked,
    };
    setActiveViewId(id);
    commitFilters(next, decoded.epics[0] ?? "");
    setActiveViewId(id);
  };

  return { filters, epic, activeViewId, setActiveViewId, onFiltersChange, setEpicAndSync, applySavedView };
}
