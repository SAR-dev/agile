"use client";

import { closestCenter, DndContext } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ChevronDown, ChevronUp, Pencil, TicketPlus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { dragAnnouncements } from "@/components/board/drag-announcements";
import { RowActionsMenu } from "@/components/meetings/row-actions-menu";
import { SortableActionItem } from "@/components/meetings/sortable-action-item";
import { PersonLink } from "@/components/people/person-link";
import { TicketChip } from "@/components/tickets/ticket-chip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { formatDate } from "@/lib/format/date";
import type { MeetingDetailView } from "@/lib/meetings/types";
import { useMeetingActionItems } from "./use-meeting-action-items";

/** Action items: add, edit, reorder (drag or buttons), delete and one-click ticket creation. */
export function MeetingActionItems({
  workspaceId,
  meeting,
  editable,
  members,
  projects,
  onMarker,
}: {
  workspaceId: string;
  meeting: MeetingDetailView;
  editable: boolean;
  members: { id: string; name: string }[];
  /** Projects the viewer can create tickets in: the target picker for an untagged meeting. */
  projects: { key: string; name: string }[];
  onMarker: (updatedAt: string) => void;
}) {
  const t = useTranslations("meetings");
  const td = useTranslations("board");
  const locale = useLocale();
  const {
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
  } = useMeetingActionItems({ workspaceId, meeting, onMarker });

  const tc = useTranslations("common");
  const [deleteTarget, setDeleteTarget] = React.useState<{ id: string; label: string } | null>(null);

  return (
    <section aria-label={t("actionItems")} className="rounded-lg border border-border bg-card p-3">
      <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("actionItems")}</h3>
      {editable && needsProject && meeting.actionItems.some((item) => !item.ticket && !item.ticketHidden) ? (
        <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground" data-slot="action-item-project">
          <Label htmlFor="action-item-project">{t("createTicketIn")}</Label>
          <select
            id="action-item-project"
            value={ticketProjectKey}
            onChange={(e) => setTicketProjectKey(e.target.value)}
            className="h-8 rounded-lg border border-border bg-card px-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <option value="">{t("project")}</option>
            {projects.map((project) => (
              <option key={project.key} value={project.key}>
                {project.name} ({project.key})
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {meeting.actionItems.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{t("noActionItems")}</p>
      ) : (
        <DndContext
          id="meeting-action-items-dnd"
          sensors={sensors}
          collisionDetection={closestCenter}
          accessibility={{ announcements: dragAnnouncements(td as (key: string, values: Record<string, string>) => string) }}
          onDragEnd={(event) => void endDrag(event)}
        >
          <SortableContext items={actionItems.map((item) => item.id)} strategy={verticalListSortingStrategy}>
            <ul className="mt-1 divide-y divide-border">
              {actionItems.map((item, index) => (
                <SortableActionItem
                  key={item.id}
                  id={item.id}
                  label={item.label}
                  draggable={editable && !item.ticket && !item.ticketHidden && !item.carriedOver && editingId !== item.id}
                >
                  {editingId === item.id ? (
                    <form onSubmit={saveItem} className="flex min-w-0 flex-1 items-center gap-2">
                      <Label htmlFor={`action-item-edit-${item.id}`} className="sr-only">
                        {t("editItem")}
                      </Label>
                      <Input
                        id={`action-item-edit-${item.id}`}
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        maxLength={255}
                        className="flex-1"
                        autoFocus
                      />
                      <select
                        aria-label={t("assignee")}
                        value={editItemAssignee}
                        onChange={(e) => setEditItemAssignee(e.target.value)}
                        className="h-8 rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                      >
                        <option value="">{t("assignee")}</option>
                        {members.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name}
                          </option>
                        ))}
                      </select>
                      <Input
                        aria-label={t("date")}
                        type="date"
                        value={editItemDue}
                        onChange={(e) => setEditItemDue(e.target.value)}
                        className="w-36"
                      />
                      <Button type="submit" variant="secondary" size="sm" disabled={itemBusyId !== null || !editLabel.trim()}>
                        {t("saveItem")}
                      </Button>
                      <Button type="button" variant="ghost" size="sm" disabled={itemBusyId !== null} onClick={() => setEditingId(null)}>
                        {t("cancelEdit")}
                      </Button>
                    </form>
                  ) : (
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      {item.carriedOver || item.ticketHidden ? null : (
                        // A converted item shows its ticket's status and cannot be ticked here.
                        <Checkbox
                          aria-label={t("markDone", { name: item.label })}
                          checked={item.ticket ? item.ticket.category === "done" : Boolean(item.completed)}
                          disabled={!editable || Boolean(item.ticket) || itemBusyId !== null}
                          onCheckedChange={(checked) => void setDone(item.id, checked === true)}
                        />
                      )}
                      <span className={item.completed ? "min-w-0 text-muted-foreground line-through" : "min-w-0"}>{item.label}</span>
                      {item.assignee ? (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <PersonLink id={item.assignee.id} className="inline-flex items-center gap-1">
                            <UserAvatar id={item.assignee.id} name={item.assignee.name} src={item.assignee.avatarUrl} className="size-5" />
                            {item.assignee.name}
                          </PersonLink>
                        </span>
                      ) : null}
                      {item.dueDate ? <span className="text-xs text-muted-foreground">{formatDate(item.dueDate, locale)}</span> : null}
                    </span>
                  )}
                  {item.carriedOver ? (
                    <Lozenge tone="neutral">{t("carriedOver")}</Lozenge>
                  ) : item.ticket ? (
                    <>
                      <Lozenge tone="done">{t("actionCreated")}</Lozenge>
                      <TicketChip
                        projectKey={item.ticket.projectKey}
                        number={item.ticket.number}
                        title={item.ticket.title}
                        category={item.ticket.category}
                      />
                    </>
                  ) : item.ticketHidden ? (
                    <Lozenge tone="done">{t("actionCreated")}</Lozenge>
                  ) : editable && editingId !== item.id ? (
                    <RowActionsMenu
                      label={t("actionsFor", { name: item.label })}
                      disabled={itemBusyId !== null || creatingId !== null}
                      groups={[
                        {
                          label: t("menuEdit"),
                          items: [
                            {
                              label: t("editItem"),
                              icon: Pencil,
                              opensEditor: true,
                              onSelect: () => startEdit(item.id, item.label, item.assignee?.id ?? "", item.dueDate ?? ""),
                            },
                            {
                              label: t("createTicket"),
                              icon: TicketPlus,
                              disabled: item.completed || (needsProject && !ticketProjectKey),
                              onSelect: () => void createTicket(item.id),
                            },
                          ],
                        },
                        {
                          label: t("menuOrder"),
                          items: [
                            { label: t("moveUp"), icon: ChevronUp, disabled: index === 0, onSelect: () => void moveItem(item.id, "up") },
                            {
                              label: t("moveDown"),
                              icon: ChevronDown,
                              disabled: index === actionItems.length - 1,
                              onSelect: () => void moveItem(item.id, "down"),
                            },
                          ],
                        },
                        {
                          label: t("menuDanger"),
                          items: [
                            {
                              label: t("deleteItem"),
                              icon: Trash2,
                              destructive: true,
                              onSelect: () => setDeleteTarget({ id: item.id, label: item.label }),
                            },
                          ],
                        },
                      ]}
                    />
                  ) : null}
                </SortableActionItem>
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
      {editable ? (
        <form onSubmit={addItem} className="mt-3 flex flex-wrap items-center gap-2">
          <Label htmlFor="action-item-label" className="sr-only">
            {t("newActionItem")}
          </Label>
          <Input
            id="action-item-label"
            value={newItem}
            onChange={(e) => setNewItem(e.target.value)}
            placeholder={t("newActionItem")}
            maxLength={255}
            className="flex-1"
          />
          <select
            aria-label={t("assignee")}
            value={newItemAssignee}
            onChange={(e) => setNewItemAssignee(e.target.value)}
            className="h-8 rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <option value="">{t("assignee")}</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
          <Input aria-label={t("date")} type="date" value={newItemDue} onChange={(e) => setNewItemDue(e.target.value)} className="w-36" />
          <Button type="submit" variant="secondary" size="sm" disabled={adding || !newItem.trim()} aria-busy={adding || undefined}>
            {t("addItem")}
          </Button>
        </form>
      ) : null}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteItemTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteItemBody", { name: deleteTarget?.label ?? "" })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteTarget && void removeItem(deleteTarget.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("deleteItem")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
