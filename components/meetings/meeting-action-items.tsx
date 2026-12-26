"use client";

import { closestCenter, DndContext } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { dragAnnouncements } from "@/components/board/drag-announcements";
import { SortableActionItem } from "@/components/meetings/sortable-action-item";
import { PersonLink } from "@/components/people/person-link";
import { TicketChip } from "@/components/tickets/ticket-chip";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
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
  } = useMeetingActionItems({ workspaceId, meeting, onMarker });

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
                  draggable={editable && !item.ticket && !item.ticketHidden && editingId !== item.id}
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
                      <span className="min-w-0">{item.label}</span>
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
                  {item.ticket ? (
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
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("moveUp")}
                        title={t("moveUp")}
                        disabled={itemBusyId !== null || index === 0}
                        onClick={() => void moveItem(item.id, "up")}
                      >
                        <ChevronUp className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("moveDown")}
                        title={t("moveDown")}
                        disabled={itemBusyId !== null || index === actionItems.length - 1}
                        onClick={() => void moveItem(item.id, "down")}
                      >
                        <ChevronDown className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("editItem")}
                        title={t("editItem")}
                        disabled={itemBusyId !== null}
                        onClick={() => startEdit(item.id, item.label, item.assignee?.id ?? "", item.dueDate ?? "")}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("deleteItem")}
                        title={t("deleteItem")}
                        disabled={itemBusyId !== null}
                        onClick={() => void removeItem(item.id)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={creatingId !== null || itemBusyId !== null || (needsProject && !ticketProjectKey)}
                        aria-busy={creatingId === item.id || undefined}
                        onClick={() => void createTicket(item.id)}
                      >
                        {t("createTicket")}
                      </Button>
                    </>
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
    </section>
  );
}
