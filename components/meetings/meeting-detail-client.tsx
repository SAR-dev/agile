"use client";

import { closestCenter, DndContext, type DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Archive, ArchiveRestore, ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  addActionItemAction,
  archiveMeetingAction,
  createIssueFromActionItemAction,
  deleteActionItemAction,
  moveActionItemAction,
  recreateAgendaAction,
  reorderActionItemAction,
  restoreMeetingAction,
  updateActionItemAction,
  updateMeetingAction,
} from "@/app/actions/meetings";
import { dragAnnouncements } from "@/components/board/drag-announcements";
import { IssueChip } from "@/components/issues/issue-chip";
import { SortableActionItem } from "@/components/meetings/sortable-action-item";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { MultiSelect } from "@/components/ui/multi-select";
import type { ActionError } from "@/lib/action-result";
import { formatDate } from "@/lib/format/date";
import type { MeetingDetailView } from "@/lib/meetings/types";

type Props = {
  ws: string;
  workspaceId: string;
  meeting: MeetingDetailView;
  canEdit: boolean;
  /** Creator / project lead / workspace owner (idea I gate for archive + restore). */
  canArchive: boolean;
  members: { id: string; name: string }[];
  /** Spaces the viewer can create pages in (for agenda recreation). */
  spaces: { key: string; name: string }[];
};

/** Meeting detail: agenda link, editable outcomes, attendees, and action items with one-click issue creation. */
export function MeetingDetailClient({ ws, workspaceId, meeting, canEdit, canArchive, members, spaces }: Props) {
  const t = useTranslations("meetings");
  const td = useTranslations("board");
  const locale = useLocale();
  const router = useRouter();
  const [outcomes, setOutcomes] = React.useState(meeting.outcomes ?? "");
  const outcomesDirty = outcomes !== (meeting.outcomes ?? "");
  const [editTitle, setEditTitle] = React.useState(meeting.title);
  const [editDate, setEditDate] = React.useState(meeting.meetingDate);
  const [editAttendees, setEditAttendees] = React.useState<string[]>(meeting.attendees.map((a) => a.id));
  const [savingMeeting, setSavingMeeting] = React.useState(false);
  const [recreateSpace, setRecreateSpace] = React.useState(spaces[0]?.key ?? "");
  const [recreating, setRecreating] = React.useState(false);
  const [savingOutcomes, setSavingOutcomes] = React.useState(false);
  const [newItem, setNewItem] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [creatingId, setCreatingId] = React.useState<string | null>(null);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editLabel, setEditLabel] = React.useState("");
  const [itemBusyId, setItemBusyId] = React.useState<string | null>(null);
  // The save marker: taken from this page's own successful saves, never from a background
  // refresh, so a change made by someone else while we were editing is always detected.
  const [marker, setMarker] = React.useState(meeting.updatedAt);
  const toLocalInput = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const [editStartsAt, setEditStartsAt] = React.useState(() => toLocalInput(meeting.startsAt));
  const [editDuration, setEditDuration] = React.useState(meeting.durationMinutes ? String(meeting.durationMinutes) : "");
  const [editLocation, setEditLocation] = React.useState(meeting.location ?? "");
  const [editVideoUrl, setEditVideoUrl] = React.useState(meeting.videoUrl ?? "");
  const [editKind, setEditKind] = React.useState(meeting.kind);
  const [archiving, setArchiving] = React.useState(false);
  const [editItemAssignee, setEditItemAssignee] = React.useState("");
  const [editItemDue, setEditItemDue] = React.useState("");
  const [newItemAssignee, setNewItemAssignee] = React.useState("");
  const [newItemDue, setNewItemDue] = React.useState("");
  const editable = canEdit && !meeting.archivedAt;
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

  const meetingDirty =
    editTitle !== meeting.title ||
    editDate !== meeting.meetingDate ||
    editAttendees.length !== meeting.attendees.length ||
    editAttendees.some((id) => !meeting.attendees.some((a) => a.id === id));
  const hasUnsaved = outcomesDirty || meetingDirty;
  React.useEffect(() => {
    if (!hasUnsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older engines only prompt when returnValue is assigned.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsaved]);

  const showError = (error: ActionError) => {
    if (error.code === "conflict") {
      toast.error(t("conflict"), { action: { label: t("reload"), onClick: () => window.location.reload() } });
      return;
    }
    toast.error(error.message);
  };

  const saveOutcomes = async () => {
    if (savingOutcomes) return;
    setSavingOutcomes(true);
    try {
      const result = await updateMeetingAction({
        workspaceId,
        meetingId: meeting.id,
        outcomes: outcomes.trim() ? outcomes : null,
        expectedUpdatedAt: marker,
      });
      if (!result.ok) {
        showError(result.error);
        return;
      }
      setMarker(result.data.updatedAt);
      toast.success(t("outcomesSaved"));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setSavingOutcomes(false);
    }
  };

  const saveMeeting = async () => {
    if (savingMeeting || !editTitle.trim() || !editDate) return;
    setSavingMeeting(true);
    try {
      const result = await updateMeetingAction({
        workspaceId,
        meetingId: meeting.id,
        title: editTitle.trim(),
        meetingDate: editDate || undefined,
        startsAt: editStartsAt ? new Date(editStartsAt).toISOString() : null,
        durationMinutes: editDuration ? Number(editDuration) : null,
        location: editLocation.trim() || null,
        videoUrl: editVideoUrl.trim() || null,
        kind: editKind,
        attendeeIds: editAttendees,
        expectedUpdatedAt: marker,
      });
      if (!result.ok) {
        showError(result.error);
        return;
      }
      setMarker(result.data.updatedAt);
      toast.success(t("meetingUpdated"));
      // The meeting saved, but the agenda page could not follow the rename/reschedule: say so.
      if (!result.data.agendaSynced) toast.warning(t("agendaNotSynced"));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setSavingMeeting(false);
    }
  };

  const recreateAgenda = async () => {
    if (recreating || !recreateSpace) return;
    setRecreating(true);
    try {
      const result = await recreateAgendaAction({ workspaceId, meetingId: meeting.id, spaceKey: recreateSpace });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("meetingUpdated"));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setRecreating(false);
    }
  };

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

  const createIssue = async (actionItemId: string) => {
    if (creatingId) return;
    setCreatingId(actionItemId);
    try {
      const result = await createIssueFromActionItemAction({ workspaceId, meetingId: meeting.id, actionItemId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      if (result.data.assigneeDropped) toast.warning(t("assigneeDropped"));
      else toast.success(t("issueCreated"));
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
        showError(result.error);
        return;
      }
      setMarker(result.data.updatedAt);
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
        showError(result.error);
        return;
      }
      setMarker(result.data.updatedAt);
      router.refresh();
    } catch {
      setDropOrder(null);
      toast.error(t("saveFailed"));
    } finally {
      setItemBusyId(null);
    }
  };

  const archiveOrRestore = async (archive: boolean) => {
    if (archiving) return;
    setArchiving(true);
    try {
      const result = archive
        ? await archiveMeetingAction({ workspaceId, meetingId: meeting.id })
        : await restoreMeetingAction({ workspaceId, meetingId: meeting.id });
      if (!result.ok) {
        showError(result.error);
        return;
      }
      toast.success(t("meetingUpdated"));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setArchiving(false);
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

  const agendaHref = meeting.agenda ? `/w/${ws}/wiki/${meeting.agenda.spaceKey}/${meeting.agenda.pageId}` : null;

  return (
    <div className="flex flex-col gap-4" data-slot="meeting-detail-page">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">{meeting.title}</h2>
        <span className="text-xs text-muted-foreground">{formatDate(meeting.meetingDate, locale)}</span>
        <span className="flex-1" />
        <span className="text-xs text-muted-foreground">{t("createdBy", { name: meeting.createdBy.name })}</span>
        {canArchive && !meeting.archivedAt ? (
          <Button type="button" variant="ghost" size="sm" disabled={archiving} onClick={() => void archiveOrRestore(true)}>
            <Archive className="size-4" aria-hidden="true" /> {t("archiveMeeting")}
          </Button>
        ) : null}
        {canArchive && meeting.archivedAt ? (
          <Button type="button" variant="secondary" size="sm" disabled={archiving} onClick={() => void archiveOrRestore(false)}>
            <ArchiveRestore className="size-4" aria-hidden="true" /> {t("restoreMeeting")}
          </Button>
        ) : null}
      </div>
      {meeting.archivedAt ? <p className="text-xs font-medium text-muted-foreground">{t("archived")}</p> : null}
      {meeting.startsAt || meeting.location || meeting.videoUrl || meeting.kind !== "other" ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {meeting.startsAt ? (
            <span>
              {new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(new Date(meeting.startsAt))}
              {meeting.durationMinutes ? ` · ${meeting.durationMinutes}m` : ""}
            </span>
          ) : null}
          <span>{t(`kind.${meeting.kind}`)}</span>
          {meeting.location ? <span>{meeting.location}</span> : null}
          {meeting.videoUrl ? (
            <a href={meeting.videoUrl} target="_blank" rel="noopener noreferrer" className="text-primary-strong underline">
              {t("videoUrl")}
            </a>
          ) : null}
        </div>
      ) : null}

      <section aria-label={t("attendees")} className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("attendees")}</span>
        {meeting.attendees.length === 0 ? (
          <span className="text-sm text-muted-foreground">{t("noAttendees")}</span>
        ) : (
          meeting.attendees.map((person) => (
            <span key={person.id} className="flex items-center gap-1.5 text-sm">
              <UserAvatar id={person.id} name={person.name} src={person.avatarUrl} className="size-6" />
              {person.name}
            </span>
          ))
        )}
      </section>

      {editable && meeting.archivedAt === null ? (
        <section aria-label={t("editMeeting")} className="rounded-lg border border-border bg-card p-3">
          <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("editMeeting")}</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-edit-title">{t("title")}</Label>
              <Input id="meeting-edit-title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={255} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-edit-date">{t("date")}</Label>
              <Input id="meeting-edit-date" type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-edit-starts-at">{t("startTime")}</Label>
              <Input
                id="meeting-edit-starts-at"
                type="datetime-local"
                value={editStartsAt}
                onChange={(e) => setEditStartsAt(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-edit-duration">{t("durationMinutes")}</Label>
              <Input
                id="meeting-edit-duration"
                type="number"
                min={5}
                max={480}
                value={editDuration}
                onChange={(e) => setEditDuration(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-edit-kind">{t("kind.label")}</Label>
              <select
                id="meeting-edit-kind"
                value={editKind}
                onChange={(e) => setEditKind(e.target.value as typeof editKind)}
                className="h-8 w-full rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {(["standup", "planning", "retro", "review", "other"] as const).map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`kind.${kind}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-edit-location">{t("location")}</Label>
              <Input id="meeting-edit-location" value={editLocation} onChange={(e) => setEditLocation(e.target.value)} maxLength={200} />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="meeting-edit-video">{t("videoUrl")}</Label>
              <Input
                id="meeting-edit-video"
                type="url"
                value={editVideoUrl}
                onChange={(e) => setEditVideoUrl(e.target.value)}
                maxLength={500}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label>{t("attendees")}</Label>
              <MultiSelect
                options={members.map((member) => ({ value: member.id, label: member.name }))}
                values={editAttendees}
                onValuesChange={setEditAttendees}
                placeholder={t("attendeesPlaceholder")}
              />
            </div>
          </div>
          <div className="mt-2 flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={savingMeeting || !editTitle.trim() || (!editDate && !editStartsAt)}
              aria-busy={savingMeeting || undefined}
              onClick={() => void saveMeeting()}
            >
              {t("saveMeeting")}
            </Button>
          </div>
        </section>
      ) : null}

      <section aria-label={t("agenda")} className="rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("agenda")}</h3>
          <span className="flex-1" />
          {agendaHref ? (
            <>
              <Button asChild variant="secondary" size="sm">
                <Link href={agendaHref}>{t("openAgenda")}</Link>
              </Button>
              {meeting.agenda?.canEdit ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href={`${agendaHref}/edit`}>{t("editAgenda")}</Link>
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
        {meeting.agendaState === "ok" && meeting.agenda ? (
          <p className="mt-2 text-sm font-medium">{meeting.agenda.title}</p>
        ) : meeting.agendaState === "restricted" ? (
          <p className="mt-2 text-sm text-muted-foreground">{t("agendaRestricted")}</p>
        ) : (
          <div className="mt-2 flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">{t("agendaMissing")}</p>
            {editable ? (
              spaces.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor="meeting-recreate-space" className="sr-only">
                    {t("space")}
                  </Label>
                  <select
                    id="meeting-recreate-space"
                    value={recreateSpace}
                    onChange={(e) => setRecreateSpace(e.target.value)}
                    className="h-8 rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    {spaces.map((space) => (
                      <option key={space.key} value={space.key}>
                        {space.name} ({space.key})
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={recreating}
                    aria-busy={recreating || undefined}
                    onClick={() => void recreateAgenda()}
                  >
                    {t("recreateAgenda")}
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">{t("noEditableSpace")}</p>
              )
            ) : null}
          </div>
        )}
      </section>

      <section aria-label={t("outcomes")} className="rounded-lg border border-border bg-card p-3">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("outcomes")}</h3>
        {editable ? (
          <div className="mt-2 flex flex-col gap-2">
            <Label htmlFor="meeting-outcomes" className="sr-only">
              {t("outcomes")}
            </Label>
            <textarea
              id="meeting-outcomes"
              value={outcomes}
              onChange={(e) => setOutcomes(e.target.value)}
              rows={5}
              maxLength={10000}
              placeholder={t("outcomesPlaceholder")}
              className="w-full rounded-lg border border-border bg-card px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            />
            <div className="flex items-center gap-2">
              {outcomesDirty ? <span className="text-xs text-muted-foreground">{t("unsavedChanges")}</span> : null}
              <span className="flex-1" />
              <Button
                type="button"
                size="sm"
                disabled={savingOutcomes || !outcomesDirty}
                aria-busy={savingOutcomes || undefined}
                onClick={() => void saveOutcomes()}
              >
                {t("saveOutcomes")}
              </Button>
            </div>
          </div>
        ) : meeting.outcomes ? (
          <p className="mt-2 text-sm whitespace-pre-wrap">{meeting.outcomes}</p>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{t("noOutcomes")}</p>
        )}
      </section>

      <section aria-label={t("actionItems")} className="rounded-lg border border-border bg-card p-3">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("actionItems")}</h3>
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
                    draggable={editable && !item.issue && editingId !== item.id}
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
                            <UserAvatar id={item.assignee.id} name={item.assignee.name} src={item.assignee.avatarUrl} className="size-5" />
                            {item.assignee.name}
                          </span>
                        ) : null}
                        {item.dueDate ? <span className="text-xs text-muted-foreground">{formatDate(item.dueDate, locale)}</span> : null}
                      </span>
                    )}
                    {item.issue ? (
                      <>
                        <Lozenge tone="done">{t("actionCreated")}</Lozenge>
                        <IssueChip
                          projectKey={item.issue.projectKey}
                          number={item.issue.number}
                          title={item.issue.title}
                          category={item.issue.category}
                        />
                      </>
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
                          disabled={creatingId !== null || itemBusyId !== null}
                          aria-busy={creatingId === item.id || undefined}
                          onClick={() => void createIssue(item.id)}
                        >
                          {t("createIssue")}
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
    </div>
  );
}
