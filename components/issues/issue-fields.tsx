"use client";

import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { setIssueStatusAction, setIssueWatcherAction, updateIssueAction } from "@/app/actions/issues";
import { createLabelAction } from "@/app/actions/projects";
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
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { MultiSelect } from "@/components/ui/multi-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
  /** Under the title on narrow screens: only the three fields people reach for most. */
  compact?: boolean;
  /** May hand-confirm a Done move past open blockers (enforced blocking). */
  canOverrideBlocked: boolean;
};

/** Right-hand editable field column shared by the full issue page and panel. */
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
  compact,
  canOverrideBlocked,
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
  const [watcherPickerOpen, setWatcherPickerOpen] = React.useState(false);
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
    </FieldRow>
  );
  const priorityRow = (
    <FieldRow label={t("priority")} busy={pendingFields.has("priority")} disabled={pendingFields.has("priority")}>
      <PriorityPicker value={pick("priority", toPriority(issue.priority))} onValueChange={(value) => change("priority", value)} />
    </FieldRow>
  );
  if (compact) {
    return (
      <div data-slot="issue-fields-compact" className="flex flex-wrap items-center gap-x-4">
        {statusRow}
        {assigneeRow}
        {priorityRow}
        {blockedDialog}
      </div>
    );
  }

  return (
    <aside data-slot="issue-fields" className="flex flex-col gap-0.5 md:border-l md:border-border md:pl-4">
      <h2 className="pb-2 text-[11px] font-semibold uppercase text-muted-foreground">{t("details")}</h2>
      {/* Below `lg` these three already show under the title (compact); keep one copy. */}
      <div className="hidden lg:contents">
        {statusRow}
        {assigneeRow}
        {priorityRow}
      </div>
      <FieldRow label={t("reporter")} inset>
        <span className="flex min-w-0 items-center gap-1.5 text-sm">
          <UserAvatar id={issue.reporter.id} name={issue.reporter.name} src={issue.reporter.avatarUrl} className="size-5" />
          <span className="truncate">{issue.reporter.name}</span>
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
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <WatcherList
            watchers={localWatchers}
            disabled={pendingFields.has("watchers")}
            onRemove={(userId) => void setWatcher(userId, false)}
          />
          <Popover
            open={watcherPickerOpen}
            onOpenChange={(open) => {
              setWatcherPickerOpen(open);
              if (open) setWatcherSelection(localWatchers.map((watcher) => watcher.id));
            }}
          >
            <PopoverTrigger asChild>
              <Button type="button" variant="secondary" size="sm" className="self-start" disabled={pendingFields.has("watchers")}>
                <Plus className="size-4" /> {t("addWatcher")}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72">
              <MultiSelect
                options={people.map((person) => ({ value: person.id, label: person.name }))}
                values={watcherSelection}
                onValuesChange={setWatcherSelection}
                placeholder={t("addWatcher")}
              />
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setWatcherPickerOpen(false)}>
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
                    if (allOk) setWatcherPickerOpen(false);
                  }}
                >
                  {te("apply")}
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </FieldRow>
      <FieldRow label={t("created")} inset>
        <span className="text-xs text-muted-foreground">{createdAt ? formatDate(createdAt, locale) : "—"}</span>
      </FieldRow>
      <FieldRow label={t("updated")} inset>
        <span className="text-xs text-muted-foreground">{formatDate(issue.updatedAt, locale)}</span>
      </FieldRow>
      <FieldRow label={t("resolvedField")} inset>
        <span className="text-xs text-muted-foreground">{issue.resolvedAt ? formatDate(issue.resolvedAt, locale) : "—"}</span>
      </FieldRow>
      {blockedDialog}
    </aside>
  );
}
