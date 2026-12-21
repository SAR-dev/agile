"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  addChecklistItemAction,
  moveChecklistItemAction,
  removeChecklistItemAction,
  renameChecklistItemAction,
  setChecklistItemDoneAction,
} from "@/app/actions/issues";
import { Checklist } from "@/components/issues/checklist";
import { useIssueRefresh } from "@/components/issues/issue-refresh";
import type { ActionResult } from "@/lib/action-result";
import type { ChecklistItemView } from "@/lib/issues/types";

/**
 * The issue's checklist (B11): the Wave 0 `Checklist` wired to server actions.
 * Edits apply optimistically and revert with a toast on failure; a successful
 * write refreshes the server data so rollup chips elsewhere stay honest.
 */
export function IssueChecklistSection({
  workspaceId,
  issueKey,
  items: initialItems,
  canEdit,
  focusAdd = false,
  adding,
  onCancel,
}: {
  workspaceId: string;
  issueKey: string;
  items: ChecklistItemView[];
  canEdit: boolean;
  /**
   * The person just opened the (empty) section: put the caret in the add field. The section itself stays
   * mounted while folded, so a half-typed item survives folding and unfolding.
   */
  focusAdd?: boolean;
  adding?: boolean;
  onCancel?: () => void;
}) {
  const t = useTranslations("issues");
  const tw = useTranslations("sharedUi.checklist");
  const refresh = useIssueRefresh();
  const [items, setItems] = React.useState<ChecklistItemView[]>(initialItems);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setItems(initialItems), [initialItems]);

  const apply = React.useCallback(
    async (
      next: ChecklistItemView[],
      call: () => Promise<ActionResult<ChecklistItemView[]>>,
      successMessage?: string,
    ): Promise<boolean> => {
      const previous = items;
      setBusy(true);
      setItems(next);
      try {
        const result = await call();
        if (!result.ok) {
          setItems(previous);
          toast.error(result.error.message);
          return false;
        }
        setItems(result.data);
        if (successMessage) toast.success(successMessage);
        refresh();
        return true;
      } finally {
        setBusy(false);
      }
    },
    [items, refresh],
  );

  const moved = (id: string, direction: "up" | "down") => {
    const index = items.findIndex((item) => item.id === id);
    const target = direction === "up" ? index - 1 : index + 1;
    if (index === -1 || target < 0 || target >= items.length) return items;
    const next = [...items];
    const [item] = next.splice(index, 1);
    if (item) next.splice(target, 0, item);
    return next;
  };

  return (
    <section aria-label={tw("title")}>
      <Checklist
        embedded
        adding={adding}
        onCancel={onCancel}
        items={items}
        disabled={!canEdit || busy}
        focusAdd={focusAdd && items.length === 0}
        onToggle={
          canEdit
            ? (id, done) =>
                void apply(
                  items.map((item) => (item.id === id ? { ...item, done } : item)),
                  () => setChecklistItemDoneAction({ workspaceId, key: issueKey, itemId: id, done }),
                )
            : undefined
        }
        onAdd={
          canEdit
            ? (label) =>
                apply(
                  [...items, { id: `temp-${items.length}-${label}`, label, done: false }],
                  () => addChecklistItemAction({ workspaceId, key: issueKey, label }),
                  t("checklistItemAdded"),
                )
            : undefined
        }
        onEdit={
          canEdit
            ? (id, label) =>
                apply(
                  items.map((item) => (item.id === id ? { ...item, label } : item)),
                  () => renameChecklistItemAction({ workspaceId, key: issueKey, itemId: id, label }),
                )
            : undefined
        }
        onRemove={
          canEdit
            ? (id) =>
                void apply(
                  items.filter((item) => item.id !== id),
                  () => removeChecklistItemAction({ workspaceId, key: issueKey, itemId: id }),
                  t("checklistItemRemoved"),
                )
            : undefined
        }
        onMove={
          canEdit
            ? (id, direction) =>
                void apply(moved(id, direction), () => moveChecklistItemAction({ workspaceId, key: issueKey, itemId: id, direction }))
            : undefined
        }
      />
    </section>
  );
}
