"use client";

import type { DragEndEvent } from "@dnd-kit/core";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type Dispatch, type SetStateAction, useRef, useState } from "react";
import { toast } from "sonner";
import { updateIssueAction } from "@/app/actions/issues";
import { rankBetween } from "@/lib/rank";
import { formatIssueKey } from "@/lib/utils";
import type { IssueView } from "./backlog-types";

type Options = {
  workspaceId: string;
  projectKey: string;
  items: IssueView[];
  setItems: Dispatch<SetStateAction<IssueView[]>>;
  /** Section ids in render order (sprints first, then the backlog). */
  sectionIds: string[];
  selectedIds: string[];
  setSelectedIds: Dispatch<SetStateAction<string[]>>;
};

/** Drag and bulk moves between sprint sections, with optimistic updates and rollback. */
export function useBacklogMoves({ workspaceId, projectKey, items, setItems, sectionIds, selectedIds, setSelectedIds }: Options) {
  const router = useRouter();
  const t = useTranslations("backlog");
  const tb = useTranslations("boardPage");
  const movingRef = useRef(false);
  const [bulkMoving, setBulkMoving] = useState(false);

  const persistSprint = async (issue: IssueView, sprintId: string | null, previous: IssueView[], rank?: string | null) => {
    if (movingRef.current) return;
    movingRef.current = true;
    try {
      const key = formatIssueKey(projectKey, issue.number);
      const result = await updateIssueAction({ workspaceId, key, sprintId, ...(rank ? { rank } : {}) });
      if (!result.ok) {
        setItems(previous);
        toast.error(result.error.message);
        return;
      }
      toast.success(sprintId ? t("movedIntoSprint") : t("movedToBacklog"));
    } finally {
      movingRef.current = false;
    }
  };

  const endDrag = ({ active, over }: DragEndEvent) => {
    if (!over || movingRef.current) return;
    const dragged = items.find((issue) => issue.id === String(active.id));
    if (!dragged) return;
    const target = String(over.id);
    const overIssue = items.find((issue) => issue.id === target);
    const isSection = target === "backlog" || sectionIds.includes(target);
    if (!isSection && !overIssue) return;
    const sprintId = isSection ? (target === "backlog" ? null : target) : (overIssue?.sprintId ?? null);
    // Rows render with the largest rank first, so a rank between `row` (below) and
    // `row - 1` (above) puts the dragged issue exactly where it was dropped.
    const sectionIssues = items.filter((issue) => issue.sprintId === sprintId && issue.id !== dragged.id);
    let rank: string | null = null;
    if (overIssue && overIssue.id !== dragged.id) {
      const index = sectionIssues.findIndex((issue) => issue.id === overIssue.id);
      rank =
        index >= 0
          ? rankBetween(sectionIssues[index]?.rank ?? null, sectionIssues[index - 1]?.rank ?? null)
          : rankBetween(sectionIssues[0]?.rank ?? null, null);
    } else if (sectionIssues.length > 0) {
      rank = rankBetween(null, sectionIssues[sectionIssues.length - 1]?.rank ?? null);
    } else {
      rank = rankBetween(null, null);
    }
    const previous = items;
    setItems((prev) => {
      const next = prev.map((issue) => (issue.id === dragged.id ? { ...issue, sprintId } : issue));
      if (overIssue && overIssue.id !== dragged.id) {
        const from = next.findIndex((issue) => issue.id === dragged.id);
        const to = next.findIndex((issue) => issue.id === overIssue.id);
        if (from >= 0 && to >= 0) {
          const reordered = [...next];
          const [moved] = reordered.splice(from, 1);
          if (moved) reordered.splice(to, 0, moved);
          return reordered;
        }
      }
      return next;
    });
    void persistSprint(dragged, sprintId, previous, rank);
  };

  const moveSelected = async (targetSprintId: string | null) => {
    if (bulkMoving || movingRef.current) return;
    const chosen = items.filter((issue) => selectedIds.includes(issue.id));
    if (chosen.length === 0) return;
    const previous = items;
    const previousById = new Map(previous.map((issue) => [issue.id, issue]));
    // Park the batch at the top of the target section, keeping their relative order.
    const sectionIssues = items.filter((issue) => issue.sprintId === targetSprintId && !selectedIds.includes(issue.id));
    let above: string | null = null;
    const ranks = new Map<string, string | null>();
    for (const issue of chosen) {
      const rank = rankBetween(sectionIssues[0]?.rank ?? null, above);
      ranks.set(issue.id, rank);
      above = rank;
    }
    setItems((prev) => prev.map((issue) => (selectedIds.includes(issue.id) ? { ...issue, sprintId: targetSprintId } : issue)));
    setBulkMoving(true);
    movingRef.current = true;
    const failedIds: string[] = [];
    try {
      for (const issue of chosen) {
        const key = formatIssueKey(projectKey, issue.number);
        const rank = ranks.get(issue.id);
        const result = await updateIssueAction({ workspaceId, key, sprintId: targetSprintId, ...(rank ? { rank } : {}) });
        if (!result.ok) failedIds.push(issue.id);
      }
    } catch {
      for (const issue of chosen) if (!failedIds.includes(issue.id)) failedIds.push(issue.id);
    } finally {
      setBulkMoving(false);
      movingRef.current = false;
    }
    if (failedIds.length > 0) {
      // Roll back only the failed items; successes keep their new section.
      setItems((prev) => prev.map((issue) => (failedIds.includes(issue.id) ? (previousById.get(issue.id) ?? issue) : issue)));
      setSelectedIds(failedIds);
      toast.error(tb("bulkMoveFailed", { count: failedIds.length }));
      return;
    }
    setSelectedIds([]);
    toast.success(tb("bulkMoved", { count: chosen.length }));
    router.refresh();
  };

  return { bulkMoving, endDrag, moveSelected };
}
