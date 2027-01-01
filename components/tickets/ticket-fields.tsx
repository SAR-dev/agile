"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createLabelAction } from "@/app/actions/projects";
import { setTicketStatusAction, updateTicketAction } from "@/app/actions/tickets";
import { formatCommentTime } from "@/components/comments/comment-time";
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
import { RequiredFieldsDialog, type RequiredValues } from "@/components/tickets/required-fields-dialog";
import { useTicketRefresh } from "@/components/tickets/ticket-refresh";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ResizeHandle, useResizableWidth } from "@/components/ui/resize-handle";
import { formatDate } from "@/lib/format/date";
import type { LabelColor } from "@/lib/projects/constants";
import { appendParagraphs } from "@/lib/tickets/description";
import type { TicketDetail } from "@/lib/tickets/types";
import { cn, formatTicketKey } from "@/lib/utils";
import type { TransitionRequiredField } from "@/lib/workspaces/transition-required-fields";
import { canMove, missingTransitionFields, type TransitionRule } from "@/lib/workspaces/transition-rules";

type Props = {
  workspaceId: string;
  ticket: TicketDetail;
  people: TicketPerson[];
  currentUserId?: string;
  statuses?: { key: string; name: string; category: "todo" | "doing" | "done" }[];
  types?: { key: string; name: string; color: string }[];
  /** Status transition rules; the status picker offers only the moves they allow. */
  transitions?: TransitionRule[];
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
  /** Side panel: the key fields in a grid above the content. */
  panel?: boolean;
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
  transitions = [],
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
  panel: sidePanel = false,
}: Props) {
  const panel = useResizableWidth("layout:ticket-details-width", { defaultWidth: 300, min: 240, max: 480 });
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

  const [showAll, setShowAll] = React.useState(false);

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
  const [blockedTarget, setBlockedTarget] = React.useState<{ status: string; values?: RequiredValues } | null>(null);
  const [required, setRequired] = React.useState<{ status: string; missing: TransitionRequiredField[]; confirmBlocked: boolean } | null>(
    null,
  );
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

  const changeStatus = async (value: string, confirmBlocked = false, values?: RequiredValues): Promise<boolean> => {
    if (pendingFields.has("status")) return false;
    setOverrides((current) => ({ ...current, status: value }));
    markPending("status");
    try {
      const input = { workspaceId, key, status: value, ...(confirmBlocked ? { confirmBlocked: true } : {}) };
      // Values asked for by the dialog are written together with the move.
      const result = values
        ? await updateTicketAction({
            ...input,
            ...values,
            ...(values.description ? { descriptionJson: appendParagraphs(ticket.descriptionJson, values.description) } : {}),
          })
        : await setTicketStatusAction(input);
      if (!result.ok) {
        rollback("status");
        if (!confirmBlocked && result.error.fields?.status === "blocked_by_open_tickets") {
          setRequired(null);
          setBlockedTarget({ status: value, values });
          return false;
        }
        const missing = missingTransitionFields(result.error.fields);
        if (missing.length > 0) {
          setRequired({ status: value, missing, confirmBlocked });
          return false;
        }
        toast.error(
          result.error.fields?.status === "transition_subtasks_open"
            ? t("transitionSubtasksOpen")
            : (result.error.message ?? terr("unexpected")),
        );
        return false;
      }
      setRequired(null);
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
    const ok = await changeStatus(blockedTarget.status, true, blockedTarget.values);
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

  const requiredDialog = required ? (
    <RequiredFieldsDialog
      missing={required.missing}
      people={people}
      labels={labels}
      busy={pendingFields.has("status")}
      onCancel={() => setRequired(null)}
      onSubmit={(values) => void changeStatus(required.status, required.confirmBlocked, values)}
    />
  ) : null;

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
      <StatusPicker
        statuses={statuses?.filter((status) =>
          canMove(transitions, pick("type", ticket.type), pick("status", ticket.status), status.key, {
            assigneeId: ticket.assignee?.id,
            reporterId: ticket.reporter.id,
          }),
        )}
        value={pick("status", ticket.status)}
        onValueChange={(value) => void changeStatus(value)}
      />
    </FieldRow>
  );
  const assigneeControl = (
    <div className="flex min-w-0 items-center">
      <AssigneePicker
        users={people}
        currentUserId={currentUserId}
        value={pick("assigneeId", ticket.assignee?.id ?? "")}
        onValueChange={(value) => change("assigneeId", value || null)}
      />
      {ticket.assignee ? (
        <PersonLink id={ticket.assignee.id} className="ml-1 shrink-0 text-xs text-primary">
          {t("viewProfile")}
        </PersonLink>
      ) : null}
    </div>
  );
  const assigneeRow = (
    <FieldRow label={t("assignee")} busy={pendingFields.has("assigneeId")} disabled={pendingFields.has("assigneeId")}>
      {assigneeControl}
    </FieldRow>
  );
  const priorityRow = (
    <FieldRow label={t("priority")} busy={pendingFields.has("priority")} disabled={pendingFields.has("priority")}>
      <PriorityPicker value={pick("priority", toPriority(ticket.priority))} onValueChange={(value) => change("priority", value)} />
    </FieldRow>
  );
  const reporterRow = (
    <FieldRow label={t("reporter")} inset>
      <span className="flex min-w-0 items-center gap-1.5 text-sm">
        <PersonLink id={ticket.reporter.id} className="flex min-w-0 items-center gap-2">
          <UserAvatar id={ticket.reporter.id} name={ticket.reporter.name} src={ticket.reporter.avatarUrl} className="size-5" />
          <span className="truncate">{ticket.reporter.name}</span>
        </PersonLink>
      </span>
    </FieldRow>
  );
  const typeRow = (
    <FieldRow label={t("type")} busy={pendingFields.has("type")} disabled={pendingFields.has("type")}>
      <TypePicker types={types} value={pick("type", ticket.type)} onValueChange={(value) => change("type", value)} />
    </FieldRow>
  );
  const sprintRow = (
    <FieldRow label={t("sprint")} busy={pendingFields.has("sprintId")} disabled={pendingFields.has("sprintId")}>
      <SprintPicker sprints={sprints} value={pick("sprintId", sprintId)} onValueChange={(value) => change("sprintId", value || null)} />
    </FieldRow>
  );
  const releaseRow = (
    <FieldRow label={t("release")} busy={pendingFields.has("releaseId")} disabled={pendingFields.has("releaseId")}>
      <ReleasePicker
        releases={releases}
        value={pick("releaseId", ticket.releaseId ?? "")}
        onValueChange={(value) => change("releaseId", value || null)}
      />
    </FieldRow>
  );
  const componentRow = (
    <FieldRow label={t("component")} busy={pendingFields.has("componentId")} disabled={pendingFields.has("componentId")}>
      <ComponentPicker
        components={components}
        value={pick("componentId", ticket.componentId ?? "")}
        onValueChange={(value) => change("componentId", value || null)}
      />
    </FieldRow>
  );
  const estimateRow = (
    <FieldRow label={t("estimate")} busy={pendingFields.has("estimate")} disabled={pendingFields.has("estimate")}>
      <EstimatePicker value={pick("estimate", ticket.points)} onValueChange={(value) => change("estimate", value)} />
    </FieldRow>
  );
  const labelsRow = (
    <FieldRow label={t("labelsField")} busy={pendingFields.has("labelIds")} disabled={pendingFields.has("labelIds")}>
      <LabelsPicker labels={labels} value={pick("labelIds", labelIds)} onValueChange={changeLabels} onCreate={createLabel} />
    </FieldRow>
  );
  const startRow = (
    <FieldRow label={t("startDate")} busy={pendingFields.has("startDate")} disabled={pendingFields.has("startDate")}>
      <StartDatePicker value={pick("startDate", ticket.startDate ?? "")} onValueChange={(value) => change("startDate", value || null)} />
    </FieldRow>
  );
  const dueRow = (
    <FieldRow label={t("dueDate")} busy={pendingFields.has("dueDate")} disabled={pendingFields.has("dueDate")}>
      <DueDatePicker value={pick("dueDate", ticket.dueDate ?? "")} onValueChange={(value) => change("dueDate", value || null)} />
    </FieldRow>
  );
  const parentRow = (
    <FieldRow label={t("parent")} busy={pendingFields.has("parentId")} disabled={pendingFields.has("parentId")}>
      <ParentPicker parents={parents} value={pick("parentId", parentId)} onValueChange={(value) => change("parentId", value || null)} />
    </FieldRow>
  );
  const customRows = (list: NonNullable<typeof fields>) =>
    list.map((field) => (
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
    ));
  const datesLine = (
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
  );

  // Rarely filled fields stay out of the way until asked for.
  const emptyOptional = [!pick("componentId", ticket.componentId), !pick("startDate", ticket.startDate), !pick("dueDate", ticket.dueDate)];
  const hiddenCount = showAll ? 0 : emptyOptional.filter(Boolean).length;
  const [noComponent, noStart, noDue] = emptyOptional.map((empty) => empty && !showAll);
  const groupHeading = "border-t border-border pt-3 pb-1 text-xs font-medium text-muted-foreground";
  const toggle = (label: string) => (
    <Button type="button" variant="ghost" size="sm" className="w-fit text-muted-foreground" onClick={() => setShowAll((value) => !value)}>
      {label}
    </Button>
  );
  if (sidePanel) {
    const required = (fields ?? []).filter((field) => field.required);
    const optional = (fields ?? []).filter((field) => !field.required);
    return (
      <div data-slot="ticket-fields-layout" className="flex flex-col gap-4">
        <aside data-slot="ticket-fields" className="flex flex-col gap-1 border-b border-border pb-2">
          <div className="grid gap-x-4 @md:grid-cols-2">
            <div data-slot="ticket-fields-primary" className="contents">
              {statusRow}
              {assigneeRow}
              {priorityRow}
              {estimateRow}
            </div>
            {sprintRow}
            {releaseRow}
            {typeRow}
            {labelsRow}
            {customRows(required)}
            {showAll ? (
              <>
                {reporterRow}
                {componentRow}
                {startRow}
                {dueRow}
                {customRows(optional)}
              </>
            ) : null}
          </div>
          {showAll ? datesLine : null}
          {toggle(showAll ? t("showFewerFields") : t("showAllFields"))}
        </aside>
        <div className="min-w-0">{children}</div>
        {blockedDialog}
        {requiredDialog}
      </div>
    );
  }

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
        <h3 className={groupHeading}>{t("planning")}</h3>
        {sprintRow}
        {releaseRow}
        {estimateRow}
        {noStart ? null : startRow}
        {noDue ? null : dueRow}
        <h3 className={cn(groupHeading, "mt-2")}>{t("context")}</h3>
        {typeRow}
        {noComponent ? null : componentRow}
        {labelsRow}
        {parentRow}
        {customRows(fields ?? [])}
        {reporterRow}
        {hiddenCount > 0 || showAll ? toggle(showAll ? t("hideEmptyFields") : t("showEmptyFields", { count: hiddenCount })) : null}
        {datesLine}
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
      {requiredDialog}
    </div>
  );
}
