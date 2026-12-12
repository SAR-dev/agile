"use client";

import * as React from "react";
import { toast } from "sonner";
import { deleteSavedFilterAction, saveSavedFilterAction, setSavedFilterSharedAction } from "@/app/actions/issues";
import type { StoredFilter } from "@/components/issues/filter-bar";
import { chipsToParams } from "@/lib/issues/filter-model";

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
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Storage unavailable; the migrated copies (if any) still saved server-side below.
    }
    if (valid.length === 0) return;
    void (async () => {
      const saved: StoredFilter[] = [];
      for (const item of valid) {
        const result = await saveSavedFilterAction({
          workspaceId,
          projectId,
          name: item.label,
          query: { version: 2, params: { ...chipsToParams(item.chips), ...(item.query ? { q: item.query } : {}) } },
        });
        if (result.ok) saved.push(result.data);
      }
      if (saved.length > 0) setServerSaved((prev) => [...prev.filter((p) => !saved.some((s) => s.label === p.label)), ...saved]);
    })();
  }, [projectKey, projectId, workspaceId]);

  const saveStoredFilter = (filter: StoredFilter) => {
    void saveSavedFilterAction({
      workspaceId,
      projectId,
      name: filter.label,
      query: { version: 2, params: filter.params },
      shared: filter.shared ?? false,
    }).then((result) => {
      if (result.ok) setServerSaved((prev) => [...prev.filter((p) => !(p.mine !== false && p.label === result.data.label)), result.data]);
      else toast.error(result.error.message);
    });
  };

  const toggleStoredShared = (filter: StoredFilter, shared: boolean) => {
    void setSavedFilterSharedAction({ workspaceId, id: filter.id, shared }).then((result) => {
      if (result.ok) setServerSaved((prev) => prev.map((item) => (item.id === result.data.id ? result.data : item)));
      else toast.error(result.error.message);
    });
  };

  const deleteStored = (filter: StoredFilter) => {
    void deleteSavedFilterAction({ workspaceId, id: filter.id }).then((result) => {
      if (result.ok) setServerSaved((prev) => prev.filter((item) => item.id !== filter.id));
      else toast.error(result.error.message);
    });
  };

  return { serverSaved, saveStoredFilter, toggleStoredShared, deleteStored };
}
