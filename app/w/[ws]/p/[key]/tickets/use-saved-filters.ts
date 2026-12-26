"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { deleteSavedFilterAction, saveSavedFilterAction, setSavedFilterSharedAction } from "@/app/actions/tickets";
import type { StoredFilter } from "@/components/tickets/filter-bar";
import { firstValues } from "@/lib/search-params";
import { chipsToParams } from "@/lib/tickets/filter-model";
import type { SavedFilterView } from "@/lib/tickets/saved-filters";

const stored = (view: SavedFilterView): StoredFilter => ({ ...view, params: firstValues(view.params) });

/** Pre-server localStorage shape (legacy chips + query). */
type LegacyStored = { label: string; chips: string[]; query: string };

/**
 * Server-saved filters for one project: the caller's own plus workspace-shared
 * views, with the one-time localStorage migration from the pre-server era.
 */
export function useSavedFilters({
  workspaceId,
  projectId,
  projectKey,
  initial,
}: {
  workspaceId: string;
  projectId: string;
  projectKey: string;
  initial: StoredFilter[];
}) {
  const t = useTranslations("tickets");
  const [serverSaved, setServerSaved] = React.useState<StoredFilter[]>(initial);
  // One-time migration: saved filters kept in localStorage before server-side
  // persistence are uploaded once, then the local copy is dropped.
  React.useEffect(() => {
    const key = `agile:saved-filters:${projectKey}`;
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      return;
    }
    if (!raw) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (!Array.isArray(parsed)) return;
    const valid = parsed.filter(
      (item): item is LegacyStored =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as LegacyStored).label === "string" &&
        Array.isArray((item as LegacyStored).chips) &&
        typeof (item as LegacyStored).query === "string",
    );
    if (valid.length === 0) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Storage unavailable; nothing else to do.
      }
      return;
    }
    void (async () => {
      const saved: StoredFilter[] = [];
      let failed = 0;
      for (const item of valid) {
        const result = await saveSavedFilterAction({
          workspaceId,
          projectId,
          name: item.label,
          query: { version: 2, params: { ...chipsToParams(item.chips), ...(item.query ? { q: item.query } : {}) } },
        });
        if (result.ok) saved.push(stored(result.data));
        else failed += 1;
      }
      if (saved.length > 0) setServerSaved((prev) => [...prev.filter((p) => !saved.some((s) => s.label === p.label)), ...saved]);
      if (failed > 0) {
        // Keep the localStorage copy so the next visit retries the failures
        // (server saves upsert by label, so retries do not duplicate).
        toast.error(t("savedFiltersKept"));
      } else {
        try {
          window.localStorage.removeItem(key);
        } catch {
          // Storage unavailable; the migrated copies are saved server-side.
        }
      }
    })();
  }, [projectKey, projectId, workspaceId, t]);

  const saveStoredFilter = async (filter: StoredFilter): Promise<boolean> => {
    const result = await saveSavedFilterAction({
      workspaceId,
      projectId,
      name: filter.label,
      query: { version: 2, params: filter.params },
      shared: filter.shared ?? false,
    });
    if (result.ok) {
      setServerSaved((prev) => [...prev.filter((p) => !(p.mine !== false && p.label === result.data.label)), stored(result.data)]);
      return true;
    }
    toast.error(result.error.message);
    return false;
  };

  const toggleStoredShared = async (filter: StoredFilter, shared: boolean): Promise<void> => {
    const result = await setSavedFilterSharedAction({ workspaceId, id: filter.id, shared });
    if (result.ok) setServerSaved((prev) => prev.map((item) => (item.id === result.data.id ? stored(result.data) : item)));
    else toast.error(result.error.message);
  };

  const deleteStored = async (filter: StoredFilter): Promise<void> => {
    const result = await deleteSavedFilterAction({ workspaceId, id: filter.id });
    if (result.ok) setServerSaved((prev) => prev.filter((item) => item.id !== filter.id));
    else toast.error(result.error.message);
  };

  return { serverSaved, saveStoredFilter, toggleStoredShared, deleteStored };
}
