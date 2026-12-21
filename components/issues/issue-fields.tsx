"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { setIssueStatusAction, setIssueWatcherAction, updateIssueAction } from "@/app/actions/issues";
import { createLabelAction } from "@/app/actions/projects";
import { formatCommentTime } from "@/components/comments/comment-time";
import { CountPopover } from "@/components/disclosure/count-popover";
import { type BlockedTransitionBlocker, BlockedTransitionDialog } from "@/components/issues/blocked-transition-dialog";
import { CustomFieldInput } from "@/components/issues/custom-field-input";
import { FieldRow } from "@/components/issues/field-row";
import { useIssueRefresh } from "@/components/issues/issue-refresh";
import { DueDatePicker } from "@/components/issues/pickers/due-date-picker";
import { AssigneePicker, ComponentPicker, ParentPicker, ReleasePicker, SprintPicker } from "@/components/issues/pickers/entity-pickers";
import { EstimatePicker, PriorityPicker, StatusPicker, TypePicker } from "@/components/issues/pickers/enum-pickers";
import { LabelsPicker } from "@/components/issues/pickers/labels-picker";
import { StartDatePicker } from "@/components/issues/pickers/start-date-picker";
import {
  type ComponentOption,
  type IssuePerson,
  type LabelOption,
  type ParentOption,
  type ReleaseOption,
  type SprintOption,
  toPriority,
} from "@/components/issues/pickers/types";
import { type Watcher, WatcherList } from "@/components/issues/watcher-list";
import { PersonLink } from "@/components/people/person-link";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { MultiSelect } from "@/components/ui/multi-select";
import { formatDate } from "@/lib/format/date";
import type { IssueDetail } from "@/lib/issues/types";
import type { LabelColor } from "@/lib/projects/constants";
import { formatIssueKey } from "@/lib/utils";

type Props = {
  workspaceId: string;
  issue: IssueDetail;
  people: IssuePerson[];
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
};

/**
 * The issue page's fields and main column, mounted once. One grid places three pieces:
 * the primary fields (status, assignee, priority), `children` (the main column) and the
 * remaining fields. Below `lg` they stack in that order, with the primary fields as a
 * row under the title; from `lg` the primary and remaining fields form one right-hand
 * column beside the main column. Placement is CSS only, so there is a single copy of the
 * pickers and of the optimistic field state, at every width.
 */
export function IssueFieldsClient({
  workspaceId,
  issue,
  people,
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
}: Props) {
  const refresh = useIssueRefresh();
  const t = useTranslations("issues");
  const tc = useTranslations("common");
  const terr = useTranslations("errors");
  const te = useTranslations("editor");
  const locale = useLocale();
  const key = formatIssueKey(issue.projectKey, issue.number);
  const labelIds = issue.labels.map((label) => label.id);
  const parentId = parents.find((parent) => formatIssueKey(parent.projectKey, parent.number) === issue.parentKey)?.id ?? "";
  const sprintId = issue.sprintId ?? "";
  const createdAt = issue.createdAt;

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
  // Once the refreshed issue arrives the local overrides are redundant.
  const serverUpdatedAt = issue.updatedAt;
  React.useEffect(() => {
    if (serverUpdatedAt) setOverrides({});
  }, [serverUpdatedAt]);

  // Watchers (F2): local mirror for optimistic add/remove while writes are in flight.
  const [localWatchers, setLocalWatchers] = React.useState<Watcher[]>(issue.watchers);
  const [watchersOpen, setWatchersOpen] = React.useState(false);
  const [watcherPicking, setWatcherPicking] = React.useState(false);
  const [watcherSelection, setWatcherSelection] = React.useState<string[]>([]);
  React.useEffect(() => {
    setLocalWatchers(issue.watchers);
  }, [issue.watchers]);

  const setWatcher = async (userId: string, watching: boolean) => {
    const person = people.find((entry) => entry.id === userId);
    setLocalWatchers((current) =>
      watching
        ? person && !current.some((watcher) => watcher.id === userId)
          ? [...current, { id: person.id, name: person.name, avatarUrl: person.avatarUrl ?? null }]
          : current
        : current.filter((watcher) => watcher.id !== userId),
    );
    markPending("watchers");
    const result = await setIssueWatcherAction({ workspaceId, key, userId, watching });
    clearPending("watchers");
    if (!result.ok) {
      setLocalWatchers(issue.watchers);
      toast.error(result.error.message);
      return false;
    }
    refresh();
    return true;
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

  const change = (field: string, value: unknown) => runField(field, value, () => updateIssueAction({ workspaceId, key, [field]: value }));

  /** Labels go in one `labelIds` write instead of a fan-out of add/remove calls. */
  const changeLabels = (next: string[]) => change("labelIds", next);

  /** Custom fields ride the same update action as a `customFields` map patch. */
  const changeCustom = (fieldId: string, value: unknown) =>
    runField(`custom:${fieldId}`, value, () => updateIssueAction({ workspaceId, key, customFields: { [fieldId]: value } }));

  // Status writes go through setIssueStatusAction; a Done move refused for
  // open blockers (enforced blocking) opens the override dialog instead of
  // toasting, after rolling the optimistic pick back.
  const [blockedTarget, setBlockedTarget] = React.useState<string | null>(null);
  const [blockedBusy, setBlockedBusy] = React.useState(false);
  const openBlockers: BlockedTransitionBlocker[] = issue.linked
    .filter((link) => link.type === "is blocked by" && link.issue.category !== "done")
    .map((link) => ({
      projectKey: link.issue.projectKey,
      number: link.issue.number,
      title: link.issue.title,
      statusName: link.issue.statusName,
      category: link.issue.category,
    }));

  const changeStatus = async (value: string, confirmBlocked = false): Promise<boolean> => {
    if (pendingFields.has("status")) return false;
    setOverrides((current) => ({ ...current, status: value }));
    markPending("status");
    try {
      const result = await setIssueStatusAction({
        workspaceId,
        key,
        status: value,
        ...(confirmBlocked ? { confirmBlocked: true } : {}),
      });
      if (!result.ok) {
        rollback("status");
        if (!confirmBlocked && result.error.fields?.status === "blocked_by_open_issues") {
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
      const result = await createLabelAction({ workspaceId, projectKey: issue.projectKey, name, color });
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
      <StatusPicker statuses={statuses} value={pick("status", issue.status)} onValueChange={(value) => void changeStatus(value)} />
    </FieldRow>
  );
  const assigneeRow = (
    <FieldRow label={t("assignee")} busy={pendingFields.has("assigneeId")} disabled={pendingFields.has("assigneeId")}>
      <AssigneePicker
        users={people}
        value={pick("assigneeId", issue.assignee?.id ?? "")}
        onValueChange={(value) => change("assigneeId", value || null)}
      />
      {issue.assignee ? (
        <PersonLink id={issue.assignee.id} className="ml-1 text-xs text-primary">
          {t("viewProfile")}
        </PersonLink>
      ) : null}
    </FieldRow>
  );
  const priorityRow = (
    <FieldRow label={t("priority")} busy={pendingFields.has("priority")} disabled={pendingFields.has("priority")}>
      <PriorityPicker value={pick("priority", toPriority(issue.priority))} onValueChange={(value) => change("priority", value)} />
    </FieldRow>
  );
  return (
    <div
      data-slot="issue-fields-layout"
      className="grid gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1fr)_260px] lg:grid-rows-[auto_1fr] lg:gap-y-0"
    >
      <div
        data-slot="issue-fields-primary"
        className="flex flex-wrap items-center gap-x-4 lg:col-start-2 lg:row-start-1 lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-x-0 lg:gap-y-0.5 lg:border-l lg:border-border lg:pl-4"
      >
        <h2 className="hidden pb-2 text-[11px] font-semibold uppercase text-muted-foreground lg:block">{t("details")}</h2>
        {statusRow}
        {assigneeRow}
        {priorityRow}
      </div>
      <div className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">{children}</div>
      <aside data-slot="issue-fields" className="flex flex-col gap-0.5 md:border-l md:border-border md:pl-4 lg:col-start-2 lg:row-start-2">
        <h2 className="pb-2 text-[11px] font-semibold uppercase text-muted-foreground lg:hidden">{t("details")}</h2>
        <FieldRow label={t("reporter")} inset>
          <span className="flex min-w-0 items-center gap-1.5 text-sm">
            <PersonLink id={issue.reporter.id} className="flex min-w-0 items-center gap-2">
              <UserAvatar id={issue.reporter.id} name={issue.reporter.name} src={issue.reporter.avatarUrl} className="size-5" />
              <span className="truncate">{issue.reporter.name}</span>
            </PersonLink>
          </span>
        </FieldRow>
        <FieldRow label={t("type")} busy={pendingFields.has("type")} disabled={pendingFields.has("type")}>
          <TypePicker types={types} value={pick("type", issue.type)} onValueChange={(value) => change("type", value)} />
        </FieldRow>
        <FieldRow label={t("sprint")} busy={pendingFields.has("sprintId")} disabled={pendingFields.has("sprintId")}>
          <SprintPicker sprints={sprints} value={pick("sprintId", sprintId)} onValueChange={(value) => change("sprintId", value || null)} />
        </FieldRow>
        <FieldRow label={t("release")} busy={pendingFields.has("releaseId")} disabled={pendingFields.has("releaseId")}>
          <ReleasePicker
            releases={releases}
            value={pick("releaseId", issue.releaseId ?? "")}
            onValueChange={(value) => change("releaseId", value || null)}
          />
        </FieldRow>
        <FieldRow label={t("component")} busy={pendingFields.has("componentId")} disabled={pendingFields.has("componentId")}>
          <ComponentPicker
            components={components}
            value={pick("componentId", issue.componentId ?? "")}
            onValueChange={(value) => change("componentId", value || null)}
          />
        </FieldRow>
        <FieldRow label={t("estimate")} busy={pendingFields.has("estimate")} disabled={pendingFields.has("estimate")}>
          <EstimatePicker value={pick("estimate", issue.points)} onValueChange={(value) => change("estimate", value)} />
        </FieldRow>
        <FieldRow label={t("labelsField")} busy={pendingFields.has("labelIds")} disabled={pendingFields.has("labelIds")}>
          <LabelsPicker labels={labels} value={pick("labelIds", labelIds)} onValueChange={changeLabels} onCreate={createLabel} />
        </FieldRow>
        <FieldRow label={t("startDate")} busy={pendingFields.has("startDate")} disabled={pendingFields.has("startDate")}>
          <StartDatePicker value={pick("startDate", issue.startDate ?? "")} onValueChange={(value) => change("startDate", value || null)} />
        </FieldRow>
        <FieldRow label={t("dueDate")} busy={pendingFields.has("dueDate")} disabled={pendingFields.has("dueDate")}>
          <DueDatePicker value={pick("dueDate", issue.dueDate ?? "")} onValueChange={(value) => change("dueDate", value || null)} />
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
              value={pick(`custom:${field.id}`, issue.customFields?.[field.id] ?? null)}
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
            open={watchersOpen}
            onOpenChange={(open) => {
              setWatchersOpen(open);
              if (!open) setWatcherPicking(false);
            }}
            disabled={pendingFields.has("watchers")}
          >
            {watcherPicking ? (
              <>
                <MultiSelect
                  options={people.map((person) => ({ value: person.id, label: person.name }))}
                  values={watcherSelection}
                  onValuesChange={setWatcherSelection}
                  placeholder={t("addWatcher")}
                />
                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setWatcherPicking(false)}>
                    {tc("cancel")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={pendingFields.has("watchers")}
                    aria-busy={pendingFields.has("watchers") || undefined}
                    onClick={async () => {
                      const current = new Set(localWatchers.map((watcher) => watcher.id));
                      const next = new Set(watcherSelection);
                      let allOk = true;
                      for (const userId of next) if (!current.has(userId)) allOk = (await setWatcher(userId, true)) && allOk;
                      for (const userId of current) if (!next.has(userId)) allOk = (await setWatcher(userId, false)) && allOk;
                      if (allOk) setWatcherPicking(false);
                    }}
                  >
                    {te("apply")}
                  </Button>
                </div>
              </>
            ) : (
              <WatcherList
                watchers={localWatchers}
                disabled={pendingFields.has("watchers")}
                onRemove={(userId) => void setWatcher(userId, false)}
                onAdd={() => {
                  setWatcherSelection(localWatchers.map((watcher) => watcher.id));
                  setWatcherPicking(true);
                }}
              />
            )}
          </CountPopover>
        </FieldRow>
        <p data-slot="issue-dates" className="pt-2 text-xs text-muted-foreground">
          {[
            t("datesLine", {
              created: createdAt ? formatDate(createdAt, locale) : "—",
              updated: formatCommentTime(issue.updatedAt, locale),
            }),
            issue.resolvedAt ? t("resolvedOn", { date: formatDate(issue.resolvedAt, locale) }) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </aside>
      {blockedDialog}
    </div>
  );
}
