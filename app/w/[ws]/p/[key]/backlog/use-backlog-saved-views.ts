"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { deleteSavedFilterAction, saveSavedFilterAction } from "@/app/actions/issues";
import { boardViewParams } from "@/lib/issues/saved-view-params";
import { paramValues } from "@/lib/search-params";
import type { BacklogFilters } from "./backlog-types";

type Options = {
  workspaceId: string;
  projectId: string;
  filters: BacklogFilters;
  epic: string;
  activeViewId: string | undefined;
  setActiveViewId: (id: string | undefined) => void;
};

/** The save/delete view dialogs and the actions behind them. */
export function useBacklogSavedViews({ workspaceId, projectId, filters, epic, activeViewId, setActiveViewId }: Options) {
  const router = useRouter();
  const tb = useTranslations("boardPage");
  const terr = useTranslations("errors");
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [saveViewName, setSaveViewName] = useState("");
  const [savingView, setSavingView] = useState(false);
  const [deletingViewId, setDeletingViewId] = useState<string | null>(null);
  const [deleteViewTarget, setDeleteViewTarget] = useState<{ id: string; name: string } | null>(null);

  const saveCurrentView = async () => {
    if (savingView) return;
    setSavingView(true);
    try {
      const result = await saveSavedFilterAction({
        workspaceId,
        projectId,
        name: saveViewName.trim(),
        shared: false,
        query: {
          version: 2,
          params: boardViewParams({
            scope: "all",
            q: filters.q,
            assigneeIds: paramValues(filters.assigneeId),
            labels: paramValues(filters.label),
            types: paramValues(filters.type),
            epics: paramValues(epic),
            mine: filters.mine,
            blocked: filters.blocked,
            groupBy: "none",
          }),
        },
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setSaveViewOpen(false);
      setSaveViewName("");
      toast.success(tb("viewSaved"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setSavingView(false);
    }
  };

  const deleteView = async (id: string) => {
    if (deletingViewId) return;
    setDeletingViewId(id);
    try {
      const result = await deleteSavedFilterAction({ workspaceId, id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeleteViewTarget(null);
      if (activeViewId === id) setActiveViewId(undefined);
      toast.success(tb("viewDeleted"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setDeletingViewId(null);
    }
  };

  return {
    saveViewOpen,
    setSaveViewOpen,
    saveViewName,
    setSaveViewName,
    savingView,
    deletingViewId,
    deleteViewTarget,
    setDeleteViewTarget,
    saveCurrentView,
    deleteView,
  };
}
