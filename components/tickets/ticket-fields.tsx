"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createLabelAction } from "@/app/actions/projects";
import { setTicketStatusAction, setTicketWatcherAction, updateTicketAction } from "@/app/actions/tickets";
import { formatCommentTime } from "@/components/comments/comment-time";
import { CountPopover } from "@/components/disclosure/count-popover";
import { PersonLink } from "@/components/people/person-link";
import { type BlockedTransitionBlocker, BlockedTransitionDialog } from "@/components/tickets/blocked-transition-dialog";
import { CustomFieldInput } from "@/components/tickets/custom-field-input";
import { FieldRow } from "@/components/tickets/field-row";
import { DueDatePicker } from "@/components/tickets/pickers/due-date-picker";
import { AssigneePicker, ComponentPicker, ParentPicker, ReleasePicker, SprintPicker } from "@/components/tickets/pickers/entity-pickers";
import { EstimatePicker, PriorityPicker, StatusPicker, TypePicker } from "@/components/tickets/pickers/enum-pickers";
import { LabelsPicker } from "@/components/tickets/pickers/labels-picker";
import { StartDatePicker } from "@/components/tickets/pickers/start-date-picker";
import {
  type ComponentOption,
  type LabelOption,
  type ParentOption,
  type ReleaseOption,
  type SprintOption,
  type TicketPerson,
  toPriority,
} from "@/components/tickets/pickers/types";
import { useTicketRefresh } from "@/components/tickets/ticket-refresh";
import { type Watcher, WatcherList } from "@/components/tickets/watcher-list";
import { UserAvatar } from "@/components/ui/avatar";
import { ResizeHandle, useResizableWidth } from "@/components/ui/resize-handle";
import { formatDate } from "@/lib/format/date";
import type { LabelColor } from "@/lib/projects/constants";
import type { TicketDetail } from "@/lib/tickets/types";
import { cn, formatTicketKey } from "@/lib/utils";

type Props = {
  workspaceId: string;
  ticket: TicketDetail;
  people: TicketPerson[];
  currentUserId?: string;
  statuses?: { key: string; name: string; category: "todo" | "doing" | "done" }[];
  types?: { key: string; name: string; color: string }[];
  fields?: import("@/lib/projects/fields").ProjectFieldView[];
  releases?: ReleaseOption[];
  components?: ComponentOption[];
  sprints: SprintOption[];
  labels: LabelOption[];
  parents: ParentOption[];
  /** The page's main column. It sits between the primary fields and the rest, so the reading and tab order is the visual one. */
  children?: React.ReactNode;
  /** May hand-confirm a Done move past open blockers (enforced blocking). */
  canOverrideBlocked: boolean;
  /** Full page: flush column borders and a resizable details column. The side sheet leaves this off. */
  fullPage?: boolean;
};

/**
 * The ticket page's fields and main column, mounted once. One grid places three pieces:
 * the primary fields (status, assignee, priority), `children` (the main column) and the
 * remaining fields. Below `lg` they stack in that order, with the primary fields as a
 * row under the title; from `lg` the primary and remaining fields form one right-hand
 * column beside the main column. Placement is CSS only, so there is a single copy of the
 * pickers and of the optimistic field state, at every width.
 */
export function TicketFieldsClient({
  workspaceId,
  ticket,
  people,
  currentUserId,
  statuses,
  types,
  fields,
  releases,
  components,
  sprints,
  labels,
  parents,
  canOverrideBlocked,
  children,
  fullPage = false,
}: Props) {
  const panel = useResizableWidth("layout:ticket-details-width", { defaultWidth: 260, min: 240, max: 480 });
  const refresh = useTicketRefresh();
  const t = useTranslations("tickets");
  const terr = useTranslations("errors");
  const locale = useLocale();
  const key = formatTicketKey(ticket.projectKey, ticket.number);
  const labelIds = ticket.labels.map((label) => label.id);
  const parentId = parents.find((parent) => formatTicketKey(parent.projectKey, parent.number) === ticket.parentKey)?.id ?? "";
  const sprintId = ticket.sprintId ?? "";
  const createdAt = ticket.createdAt;

  // Fields update optimistically: the picker moves immediately, the row shows a
  // spinner while the write is in flight, and a failure rolls the value back.
  const [overrides, setOverrides] = React.useState<Record<string, unknown>>({});
  const [pendingFields, setPendingFields] = React.useState<ReadonlySet<string>>(new Set());
  const markPending = (field: string) => setPendingFields((prev) => new Set(prev).add(field));
  const clearPending = (field: string) =>
    setPendingFields((prev) => {
      const next = new Set(prev);
      next.delete(field);
      return next;
    });
  // Once the refreshed ticket arrives the local overrides are redundant.
  const serverUpdatedAt = ticket.updatedAt;
  React.useEffect(() => {
    if (serverUpdatedAt) setOverrides({});
  }, [serverUpdatedAt]);

  // Watchers (F2): local mirror for optimistic add/remove while a write is in flight.
  const [localWatchers, setLocalWatchers] = React.useState<Watcher[]>(ticket.watchers);
  // A ref, so a second click in the same tick as the first is ignored too.
  const watcherSaving = React.useRef(false);
  React.useEffect(() => {
    setLocalWatchers(ticket.watchers);
  }, [ticket.watchers]);

  const setWatcher = async (userId: string, watching: boolean) => {
    if (watcherSaving.current) return;
    watcherSaving.current = true;
    const previous = localWatchers;
    const person = people.find((entry) => entry.id === userId);
    setLocalWatchers(
      watching
        ? person
          ? [...previous, { id: person.id, name: person.name, avatarUrl: person.avatarUrl ?? null, reason: "manual" }]
          : previous
        : previous.filter((watcher) => watcher.id !== userId),
    );
    markPending("watchers");
    try {
      const result = await setTicketWatcherAction({ workspaceId, key, userId, watching });
      if (!result.ok) {
        setLocalWatchers(previous);
        toast.error(result.error.message);
        return;
      }
      setLocalWatchers(result.data.watchers);
      refresh();
    } catch {
      setLocalWatchers(previous);
      toast.error(terr("unexpected"));
    } finally {
      watcherSaving.current = false;
      clearPending("watchers");
    }
  };

  const pick = <T,>(field: string, fallback: T): T => (field in overrides ? (overrides[field] as T) : fallback);

  const rollback = (field: string) =>
    setOverrides((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });

  /**
   * One optimistic field write: override immediately, track the field as
   * pending (its picker disables via the row fieldset), roll back with a
   * toast on failure or thrown error. Re-entry for the same field is
   * ignored while its write is in flight.
   */
  const runField = async (
    field: string,
    value: unknown,
    call: () => Promise<{ ok: boolean; error?: { message: string } }>,
  ): Promise<boolean> => {
    if (pendingFields.has(field)) return false;
    setOverrides((current) => ({ ...current, [field]: value }));
    markPending(field);
    try {
      const result = await call();
      if (!result.ok) {
        rollback(field);
        toast.error(result.error?.message ?? terr("unexpected"));
        return false;
      }
      refresh();
      return true;
    } catch {
      rollback(field);
      toast.error(terr("unexpected"));
      return false;
    } finally {
      clearPending(field);
    }
  };

  const change = (field: string, value: unknown) => runField(field, value, () => updateTicketAction({ workspaceId, key, [field]: value }));

  /** Labels go in one `labelIds` write instead of a fan-out of add/remove calls. */
  const changeLabels = (next: string[]) => change("labelIds", next);

  /** Custom fields ride the same update action as a `customFields` map patch. */
  const changeCustom = (fieldId: string, value: unknown) =>
    runField(`custom:${fieldId}`, value, () => updateTicketAction({ workspaceId, key, customFields: { [fieldId]: value } }));

  // Status writes go through setTicketStatusAction; a Done move refused for
  // open blockers (enforced blocking) opens the override dialog instead of
  // toasting, after rolling the optimistic pick back.
  const [blockedTarget, setBlockedTarget] = React.useState<string | null>(null);
  const [blockedBusy, setBlockedBusy] = React.useState(false);
  const openBlockers: BlockedTransitionBlocker[] = ticket.linked
    .filter((link) => link.type === "is blocked by" && link.ticket.category !== "done")
    .map((link) => ({
      projectKey: link.ticket.projectKey,
      number: link.ticket.number,
      title: link.ticket.title,
      statusName: link.ticket.statusName,
      category: link.ticket.category,
    }));

  const changeStatus = async (value: string, confirmBlocked = false): Promise<boolean> => {
    if (pendingFields.has("status")) return false;
    setOverrides((current) => ({ ...current, status: value }));
    markPending("status");
    try {
      const result = await setTicketStatusAction({
        workspaceId,
        key,
        status: value,
        ...(confirmBlocked ? { confirmBlocked: true } : {}),
      });
      if (!result.ok) {
        rollback("status");
        if (!confirmBlocked && result.error.fields?.status === "blocked_by_open_tickets") {
          setBlockedTarget(value);
          return false;
        }
        toast.error(result.error.message ?? terr("unexpected"));
        return false;
      }
      refresh();
      return true;
    } catch {
      rollback("status");
      toast.error(terr("unexpected"));
      return false;
    } finally {
      clearPending("status");
    }
  };

  const confirmBlockedMove = async () => {
    if (!blockedTarget || blockedBusy) return;
    setBlockedBusy(true);
    const ok = await changeStatus(blockedTarget, true);
    setBlockedBusy(false);
    setBlockedTarget(null);
    if (ok) toast.success(t("statusUpdated"));
  };

  const blockedDialog = (
    <BlockedTransitionDialog
      open={blockedTarget !== null}
      onOpenChange={(open) => {
        if (!open && !blockedBusy) setBlockedTarget(null);
      }}
      blockers={openBlockers}
      canOverride={canOverrideBlocked}
      busy={blockedBusy}
      onConfirm={() => void confirmBlockedMove()}
    />
  );

  /** Create a label from the picker; `label:manage` is enforced by the action. Returns false to keep the picker's query. */
  const createLabel = async (name: string, color: LabelColor): Promise<boolean> => {
    try {
      const result = await createLabelAction({ workspaceId, projectKey: ticket.projectKey, name, color });
      if (!result.ok) {
        toast.error(result.error.message);
        return false;
      }
      toast.success(t("labelCreated", { name }));
      changeLabels([...pick("labelIds", labelIds), result.data.id]);
      refresh();
      return true;
    } catch {
      toast.error(terr("unexpected"));
      return false;
    }
  };

  const statusRow = (
    <FieldRow label={t("status")} busy={pendingFields.has("status")} disabled={pendingFields.has("status")}>
      <StatusPicker statuses={statuses} value={pick("status", ticket.status)} onValueChange={(value) => void changeStatus(value)} />
    </FieldRow>
  );
  const assigneeRow = (
    <FieldRow label={t("assignee")} busy={pendingFields.has("assigneeId")} disabled={pendingFields.has("assigneeId")}>
      <AssigneePicker
        users={people}
        currentUserId={currentUserId}
        value={pick("assigneeId", ticket.assignee?.id ?? "")}
        onValueChange={(value) => change("assigneeId", value || null)}
      />
      {ticket.assignee ? (
        <PersonLink id={ticket.assignee.id} className="ml-1 text-xs text-primary">
          {t("viewProfile")}
        </PersonLink>
      ) : null}
    </FieldRow>
  );
  const priorityRow = (
    <FieldRow label={t("priority")} busy={pendingFields.has("priority")} disabled={pendingFields.has("priority")}>
      <PriorityPicker value={pick("priority", toPriority(ticket.priority))} onValueChange={(value) => change("priority", value)} />
    </FieldRow>
  );
  return (
    <div
      data-slot="ticket-fields-layout"
      style={fullPage ? ({ "--details-width": `${panel.width}px` } as React.CSSProperties) : undefined}
      className={cn(
        "grid gap-y-4",
        fullPage
          ? "flex-1 content-start px-5 pb-8 lg:grid-cols-[minmax(0,1fr)_min(var(--details-width),50%)] lg:grid-rows-[auto_1fr] lg:content-stretch lg:gap-y-0 lg:px-0 lg:pb-0"
          : "gap-x-6 @2xl:grid-cols-[minmax(0,1fr)_260px] @2xl:grid-rows-[auto_1fr] @2xl:gap-y-0",
      )}
    >
      <div
        data-slot="ticket-fields-primary"
        className={cn(
          "flex flex-wrap items-center gap-x-4",
          fullPage
            ? "pt-4 lg:col-start-2 lg:row-start-1 lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-x-0 lg:gap-y-0.5 lg:border-l lg:border-border lg:px-4"
            : "@2xl:col-start-2 @2xl:row-start-1 @2xl:flex-col @2xl:flex-nowrap @2xl:items-stretch @2xl:gap-x-0 @2xl:gap-y-0.5 @2xl:border-l @2xl:border-border @2xl:pl-4",
        )}
      >
        <h2 className={cn("hidden pb-2 text-[11px] font-semibold uppercase text-muted-foreground", fullPage ? "lg:block" : "@2xl:block")}>
          {t("details")}
        </h2>
        {statusRow}
        {assigneeRow}
        {priorityRow}
      </div>
      <div
        className={cn(
          "min-w-0",
          fullPage ? "lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:p-5 lg:pb-8" : "@2xl:col-start-1 @2xl:row-span-2 @2xl:row-start-1",
        )}
      >
        {children}
      </div>
      <aside
        data-slot="ticket-fields"
        className={cn(
          "flex flex-col gap-0.5",
          fullPage
            ? "lg:col-start-2 lg:row-start-2 lg:border-l lg:border-border lg:px-4 lg:pb-8"
            : "@2xl:col-start-2 @2xl:row-start-2 @2xl:border-l @2xl:border-border @2xl:pl-4",
        )}
      >
        <h2 className={cn("pb-2 text-[11px] font-semibold uppercase text-muted-foreground", fullPage ? "lg:hidden" : "@2xl:hidden")}>
          {t("details")}
        </h2>
        <FieldRow label={t("reporter")} inset>
          <span className="flex min-w-0 items-center gap-1.5 text-sm">
            <PersonLink id={ticket.reporter.id} className="flex min-w-0 items-center gap-2">
              <UserAvatar id={ticket.reporter.id} name={ticket.reporter.name} src={ticket.reporter.avatarUrl} className="size-5" />
              <span className="truncate">{ticket.reporter.name}</span>
            </PersonLink>
          </span>
        </FieldRow>
        <FieldRow label={t("type")} busy={pendingFields.has("type")} disabled={pendingFields.has("type")}>
          <TypePicker types={types} value={pick("type", ticket.type)} onValueChange={(value) => change("type", value)} />
        </FieldRow>
        <FieldRow label={t("sprint")} busy={pendingFields.has("sprintId")} disabled={pendingFields.has("sprintId")}>
          <SprintPicker sprints={sprints} value={pick("sprintId", sprintId)} onValueChange={(value) => change("sprintId", value || null)} />
        </FieldRow>
        <FieldRow label={t("release")} busy={pendingFields.has("releaseId")} disabled={pendingFields.has("releaseId")}>
          <ReleasePicker
            releases={releases}
            value={pick("releaseId", ticket.releaseId ?? "")}
            onValueChange={(value) => change("releaseId", value || null)}
          />
        </FieldRow>
        <FieldRow label={t("component")} busy={pendingFields.has("componentId")} disabled={pendingFields.has("componentId")}>
          <ComponentPicker
            components={components}
            value={pick("componentId", ticket.componentId ?? "")}
            onValueChange={(value) => change("componentId", value || null)}
          />
        </FieldRow>
        <FieldRow label={t("estimate")} busy={pendingFields.has("estimate")} disabled={pendingFields.has("estimate")}>
          <EstimatePicker value={pick("estimate", ticket.points)} onValueChange={(value) => change("estimate", value)} />
        </FieldRow>
        <FieldRow label={t("labelsField")} busy={pendingFields.has("labelIds")} disabled={pendingFields.has("labelIds")}>
          <LabelsPicker labels={labels} value={pick("labelIds", labelIds)} onValueChange={changeLabels} onCreate={createLabel} />
        </FieldRow>
        <FieldRow label={t("startDate")} busy={pendingFields.has("startDate")} disabled={pendingFields.has("startDate")}>
          <StartDatePicker
            value={pick("startDate", ticket.startDate ?? "")}
            onValueChange={(value) => change("startDate", value || null)}
          />
        </FieldRow>
        <FieldRow label={t("dueDate")} busy={pendingFields.has("dueDate")} disabled={pendingFields.has("dueDate")}>
          <DueDatePicker value={pick("dueDate", ticket.dueDate ?? "")} onValueChange={(value) => change("dueDate", value || null)} />
        </FieldRow>
        <FieldRow label={t("parent")} busy={pendingFields.has("parentId")} disabled={pendingFields.has("parentId")}>
          <ParentPicker parents={parents} value={pick("parentId", parentId)} onValueChange={(value) => change("parentId", value || null)} />
        </FieldRow>
        {(fields ?? []).map((field) => (
          <FieldRow
            key={field.id}
            label={field.required ? `${field.label} *` : field.label}
            busy={pendingFields.has(`custom:${field.id}`)}
            disabled={pendingFields.has(`custom:${field.id}`)}
          >
            <CustomFieldInput
              field={field}
              value={pick(`custom:${field.id}`, ticket.customFields?.[field.id] ?? null)}
              people={people}
              disabled={pendingFields.has(`custom:${field.id}`)}
              onChange={(value) => changeCustom(field.id, value)}
            />
          </FieldRow>
        ))}
        <FieldRow label={t("watchers")} busy={pendingFields.has("watchers")} disabled={pendingFields.has("watchers")}>
          <CountPopover
            label={t("watchingCount", { count: localWatchers.length })}
            ariaLabel={t("watchers")}
            disabled={pendingFields.has("watchers")}
            contentClassName="p-0"
          >
            <WatcherList
              people={people}
              watchers={localWatchers}
              busy={pendingFields.has("watchers")}
              onToggle={(userId, watching) => void setWatcher(userId, watching)}
            />
          </CountPopover>
        </FieldRow>
        <p data-slot="ticket-dates" className="pt-2 text-xs text-muted-foreground">
          {[
            t("datesLine", {
              created: createdAt ? formatDate(createdAt, locale) : "—",
              updated: formatCommentTime(ticket.updatedAt, locale),
            }),
            ticket.resolvedAt ? t("resolvedOn", { date: formatDate(ticket.resolvedAt, locale) }) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </aside>
      {fullPage ? (
        <ResizeHandle
          label={t("resizeDetails")}
          edge="left"
          panel={panel}
          className="relative z-10 hidden -translate-x-1/2 justify-self-start lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:flex"
        />
      ) : null}
      {blockedDialog}
    </div>
  );
}
