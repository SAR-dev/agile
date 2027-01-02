"use client";

import { type DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  addActionItemAction,
  createTicketFromActionItemAction,
  deleteActionItemAction,
  moveActionItemAction,
  reorderActionItemAction,
  setActionItemDoneAction,
  updateActionItemAction,
} from "@/app/actions/meetings";
import type { MeetingDetailView } from "@/lib/meetings/types";
import { showActionError } from "./meeting-hooks";

/**
 * State and actions of the meeting action-items list: the optimistic drag
 * order, per-row busy flags, the inline edit draft and every server call.
 * Returned as one object for the list component to render.
 */
export function useMeetingActionItems({
  workspaceId,
  meeting,
  onMarker,
}: {
  workspaceId: string;
  meeting: MeetingDetailView;
  onMarker: (updatedAt: string) => void;
}) {
  const t = useTranslations("meetings");
  const router = useRouter();
  const [newItem, setNewItem] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [creatingId, setCreatingId] = React.useState<string | null>(null);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editLabel, setEditLabel] = React.useState("");
  const [itemBusyId, setItemBusyId] = React.useState<string | null>(null);
  const [editItemAssignee, setEditItemAssignee] = React.useState("");
  const [editItemDue, setEditItemDue] = React.useState("");
  const [newItemAssignee, setNewItemAssignee] = React.useState("");
  const [newItemDue, setNewItemDue] = React.useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // Optimistic order while a drop is saving, so the row does not snap back before the refresh lands.
  const [dropOrder, setDropOrder] = React.useState<string[] | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a fresh server list (new array identity) supersedes the optimistic order
  React.useEffect(() => setDropOrder(null), [meeting.actionItems]);
  const actionItems = React.useMemo(() => {
    if (!dropOrder) return meeting.actionItems;
    const byId = new Map(meeting.actionItems.map((item) => [item.id, item]));
    const ordered = dropOrder.flatMap((id) => byId.get(id) ?? []);
    return ordered.length === meeting.actionItems.length ? ordered : meeting.actionItems;
  }, [dropOrder, meeting.actionItems]);

  const addItem = async (event: React.FormEvent) => {
    event.preventDefault();
    if (adding || !newItem.trim()) return;
    setAdding(true);
    try {
      const result = await addActionItemAction({
        workspaceId,
        meetingId: meeting.id,
        label: newItem.trim(),
        assigneeId: newItemAssignee || null,
        dueDate: newItemDue || null,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setNewItem("");
      setNewItemAssignee("");
      setNewItemDue("");
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setAdding(false);
    }
  };

  // An untagged meeting has no default project: the picker below the list chooses where tickets are created.
  const [ticketProjectKey, setTicketProjectKey] = React.useState("");
  const needsProject = !meeting.projectKey;

  const createTicket = async (actionItemId: string) => {
    if (creatingId) return;
    if (needsProject && !ticketProjectKey) {
      toast.error(t("projectRequired"));
      return;
    }
    setCreatingId(actionItemId);
    try {
      const result = await createTicketFromActionItemAction({
        workspaceId,
        meetingId: meeting.id,
        actionItemId,
        ...(needsProject ? { projectKey: ticketProjectKey } : {}),
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      if (result.data.assigneeDropped) toast.warning(t("assigneeDropped"));
      else toast.success(t("ticketCreated"));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setCreatingId(null);
    }
  };

  const startEdit = (id: string, label: string, assigneeId: string, dueDate: string) => {
    setEditingId(id);
    setEditLabel(label);
    setEditItemAssignee(assigneeId);
    setEditItemDue(dueDate);
  };

  const moveItem = async (actionItemId: string, direction: "up" | "down") => {
    if (itemBusyId) return;
    setItemBusyId(actionItemId);
    try {
      const result = await moveActionItemAction({ workspaceId, meetingId: meeting.id, actionItemId, direction });
      if (!result.ok) {
        showActionError(result.error, { conflict: t("conflict"), reload: t("reload") });
        return;
      }
      onMarker(result.data.updatedAt);
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setItemBusyId(null);
    }
  };

  const endDrag = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id || itemBusyId) return;
    const from = actionItems.findIndex((item) => item.id === active.id);
    const to = actionItems.findIndex((item) => item.id === over.id);
    if (from < 0 || to < 0) return;
    const actionItemId = String(active.id);
    // Moving down lands below the row it was dropped on, moving up lands above it (arrayMove semantics).
    const target = to > from ? { afterId: String(over.id) } : { beforeId: String(over.id) };
    const next = actionItems.map((item) => item.id);
    next.splice(from, 1);
    next.splice(to, 0, actionItemId);
    setDropOrder(next);
    setItemBusyId(actionItemId);
    try {
      const result = await reorderActionItemAction({ workspaceId, meetingId: meeting.id, actionItemId, ...target });
      if (!result.ok) {
        setDropOrder(null);
        showActionError(result.error, { conflict: t("conflict"), reload: t("reload") });
        return;
      }
      onMarker(result.data.updatedAt);
      router.refresh();
    } catch {
      setDropOrder(null);
      toast.error(t("saveFailed"));
    } finally {
      setItemBusyId(null);
    }
  };

  const saveItem = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingId || itemBusyId || !editLabel.trim()) return;
    setItemBusyId(editingId);
    try {
      const result = await updateActionItemAction({
        workspaceId,
        meetingId: meeting.id,
        actionItemId: editingId,
        label: editLabel.trim(),
        assigneeId: editItemAssignee || null,
        dueDate: editItemDue || null,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("itemUpdated"));
      setEditingId(null);
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setItemBusyId(null);
    }
  };

  const setDone = async (actionItemId: string, done: boolean) => {
    if (itemBusyId) return;
    setItemBusyId(actionItemId);
    try {
      const result = await setActionItemDoneAction({ workspaceId, meetingId: meeting.id, actionItemId, done });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setItemBusyId(null);
    }
  };

  const removeItem = async (actionItemId: string) => {
    if (itemBusyId) return;
    setItemBusyId(actionItemId);
    try {
      const result = await deleteActionItemAction({ workspaceId, meetingId: meeting.id, actionItemId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("itemDeleted"));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setItemBusyId(null);
    }
  };

  return {
    actionItems,
    needsProject,
    ticketProjectKey,
    setTicketProjectKey,
    sensors,
    newItem,
    setNewItem,
    newItemAssignee,
    setNewItemAssignee,
    newItemDue,
    setNewItemDue,
    adding,
    creatingId,
    editingId,
    editLabel,
    setEditLabel,
    editItemAssignee,
    setEditItemAssignee,
    editItemDue,
    setEditItemDue,
    itemBusyId,
    setEditingId,
    addItem,
    createTicket,
    startEdit,
    moveItem,
    endDrag,
    saveItem,
    removeItem,
    setDone,
  };
}
