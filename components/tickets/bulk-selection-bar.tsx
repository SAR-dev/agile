"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { bulkUpdateTicketsAction } from "@/app/actions/tickets";
import { BulkActionBar } from "@/components/tickets/bulk-action-bar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PerItemResult } from "@/components/ui/per-item-results";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { BulkTicketChange } from "@/lib/tickets/bulk";
import { formatTicketKey } from "@/lib/utils";
import { canMove, missingTransitionFields, type TransitionRule } from "@/lib/workspaces/transition-rules";

type SelectedTicket = {
  id: string;
  projectKey: string;
  number: number;
  type?: string;
  status?: string;
  assignee?: { id: string } | null;
  reporter?: { id: string } | null;
};
type Person = { id: string; name: string; deactivated?: boolean };
type Status = string;

export type BulkFieldOption = { id: string; label: string; kind: string; options?: string[] | null };

type DialogKind = "status" | "assignee" | "priority" | "sprint" | "release" | "component" | "labels" | "due" | "custom";

const PRIORITIES = ["highest", "high", "medium", "low", "lowest"] as const;

/**
 * Multi-select toolbar (A5): every action goes through the server bulk
 * endpoint and reports per-ticket results; only wired actions are offered.
 */
export function BulkSelectionBar({
  workspaceId,
  projectKey,
  selected,
  people,
  statuses: statusList,
  transitions = [],
  sprints = [],
  releases = [],
  components = [],
  labels = [],
  fields = [],
  onClear,
}: {
  workspaceId: string;
  projectKey: string;
  selected: SelectedTicket[];
  people: Person[];
  statuses?: { key: string; name: string }[];
  transitions?: TransitionRule[];
  sprints?: { id: string; name: string; state?: string }[];
  releases?: { id: string; name: string }[];
  components?: { id: string; name: string }[];
  labels?: { id: string; name: string }[];
  fields?: BulkFieldOption[];
  onClear: () => void;
}) {
  const router = useRouter();
  const t = useTranslations("tickets");
  const te = useTranslations("enums");
  const statuses: { value: Status; label: string }[] =
    statusList && statusList.length > 0
      ? statusList.map((status) => ({ value: status.key, label: status.name }))
      : [
          { value: "todo", label: te("ticketStatus.todo") },
          { value: "in_progress", label: te("ticketStatus.in_progress") },
          { value: "done", label: te("ticketStatus.done") },
        ];
  // Only statuses every selected ticket can move to.
  const movable = statuses.filter((status) =>
    selected.every((ticket) =>
      canMove(transitions, ticket.type ?? "", ticket.status ?? "", status.value, {
        assigneeId: ticket.assignee?.id,
        reporterId: ticket.reporter?.id,
      }),
    ),
  );
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<PerItemResult[] | undefined>(undefined);
  const [lastChange, setLastChange] = useState<{ keys: string[]; change: BulkTicketChange } | null>(null);
  const [labelSelection, setLabelSelection] = useState<string[]>([]);
  const [dueValue, setDueValue] = useState("");
  const [customFieldId, setCustomFieldId] = useState("");
  const [customValue, setCustomValue] = useState("");

  const selectedKeys = selected.map((ticket) => formatTicketKey(ticket.projectKey, ticket.number));
  const activeField = fields.find((field) => field.id === customFieldId) ?? null;

  const resultMessage = (message: string) =>
    message === "applied"
      ? t("bulkApplied")
      : message === "not_found"
        ? t("bulkNotFound")
        : message === "wrong_project"
          ? t("bulkWrongProject")
          : message === "duplicate"
            ? t("bulkDuplicate")
            : message;

  const failureMessage = (message: string, errorFields?: Record<string, string>) => {
    if (errorFields?.status === "transition_not_allowed") return t("transitionNotAllowed");
    if (errorFields?.status === "transition_not_permitted") return t("transitionNotPermitted");
    if (errorFields?.status === "transition_subtasks_open") return t("transitionSubtasksOpen");
    const missing = missingTransitionFields(errorFields);
    if (missing.length === 0) return resultMessage(message);
    return t("transitionRequires", { fields: missing.map((field) => t(`transitionField.${field}`)).join(", ") });
  };

  const runBulk = async (change: BulkTicketChange, keys: string[] = selectedKeys) => {
    setBusy(true);
    setLastChange({ keys, change });
    const result = await bulkUpdateTicketsAction({ workspaceId, projectKey, keys, change });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setResults(
      result.data.map((row) => ({ id: row.key, label: row.key, status: row.status, message: failureMessage(row.message, row.fields) })),
    );
    setDialog(null);
    if (result.data.every((row) => row.status === "success")) onClear();
    router.refresh();
  };

  const retryFailed = () => {
    if (!lastChange || !results) return;
    const failedKeys = results.filter((row) => row.status === "failed").map((row) => row.label);
    if (failedKeys.length > 0) void runBulk(lastChange.change, failedKeys);
  };

  const openDialog = (kind: DialogKind) => {
    if (kind === "labels") setLabelSelection([]);
    if (kind === "custom") {
      setCustomFieldId(fields[0]?.id ?? "");
      setCustomValue("");
    }
    setDialog(kind);
  };

  const matches = people
    .filter((person) => !person.deactivated && person.name.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 20);
  const openSprints = sprints.filter((sprint) => sprint.state !== "completed");
  const customValueValid =
    activeField !== null && customValue.trim() !== "" && (activeField.kind !== "number" || Number.isFinite(Number(customValue)));

  const parsedCustomValue = (): unknown => {
    if (!activeField) return null;
    if (activeField.kind === "number") return Number(customValue);
    if (activeField.kind === "checkbox") return customValue === "true";
    return customValue;
  };

  const titles: Record<DialogKind, string> = {
    status: t("changeStatus"),
    assignee: t("changeAssignee"),
    priority: t("priority"),
    sprint: t("bulkMoveToSprint"),
    release: t("bulkRelease"),
    component: t("bulkComponent"),
    labels: t("bulkLabels"),
    due: t("bulkDueDate"),
    custom: t("bulkCustomField"),
  };

  const optionButtons = (options: { value: string | null; label: string }[], onPick: (value: string | null) => void) => (
    <div className="flex flex-col gap-1.5">
      {options.map((option) => (
        <Button key={option.label} type="button" variant="secondary" disabled={busy} onClick={() => void onPick(option.value)}>
          {option.label}
        </Button>
      ))}
    </div>
  );

  return (
    <>
      <BulkActionBar
        selectedCount={selected.length}
        onClear={onClear}
        onStatus={() => openDialog("status")}
        onAssign={() => openDialog("assignee")}
        onPriority={() => openDialog("priority")}
        onMove={() => openDialog("sprint")}
        onRelease={() => openDialog("release")}
        onComponent={() => openDialog("component")}
        onLabels={() => openDialog("labels")}
        onDue={() => openDialog("due")}
        onCustom={fields.length > 0 ? () => openDialog("custom") : undefined}
        results={results}
        resultsLoading={busy}
        onRetryFailed={retryFailed}
      />

      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (open || busy) return;
          setQuery("");
          setDueValue("");
          setDialog(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{dialog ? titles[dialog] : ""}</DialogTitle>
            <DialogDescription>{t("appliesToSelected", { count: selected.length })}</DialogDescription>
          </DialogHeader>

          {dialog === "status" && movable.length === 0 ? <p className="text-sm text-muted-foreground">{t("noSharedStatus")}</p> : null}
          {dialog === "status"
            ? optionButtons(
                movable.map((status) => ({ value: status.value, label: status.label })),
                (value) => runBulk({ status: value ?? undefined }),
              )
            : null}

          {dialog === "assignee" ? (
            <>
              <Input
                aria-label={t("searchPeople")}
                placeholder={t("searchPeople")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                <Button type="button" variant="secondary" disabled={busy} onClick={() => void runBulk({ assigneeId: null })}>
                  {t("unassigned")}
                </Button>
                {matches.map((person) => (
                  <Button
                    key={person.id}
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void runBulk({ assigneeId: person.id })}
                  >
                    {person.name}
                  </Button>
                ))}
              </div>
            </>
          ) : null}

          {dialog === "priority"
            ? optionButtons(
                PRIORITIES.map((priority) => ({ value: priority, label: te(`priority.${priority}`) })),
                (value) => runBulk({ priority: value as BulkTicketChange["priority"] }),
              )
            : null}

          {dialog === "sprint"
            ? optionButtons(
                [{ value: null, label: t("bulkClearField") }, ...openSprints.map((sprint) => ({ value: sprint.id, label: sprint.name }))],
                (value) => runBulk({ sprintId: value }),
              )
            : null}

          {dialog === "release"
            ? optionButtons(
                [{ value: null, label: t("bulkClearField") }, ...releases.map((release) => ({ value: release.id, label: release.name }))],
                (value) => runBulk({ releaseId: value }),
              )
            : null}

          {dialog === "component"
            ? optionButtons(
                [
                  { value: null, label: t("bulkClearField") },
                  ...components.map((component) => ({ value: component.id, label: component.name })),
                ],
                (value) => runBulk({ componentId: value }),
              )
            : null}

          {dialog === "labels" ? (
            <>
              <p className="text-xs text-muted-foreground">{t("bulkReplaceLabels")}</p>
              <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                {labels.map((label) => (
                  <label key={label.id} htmlFor={`bulk-label-${label.id}`} className="flex h-8 items-center gap-2 px-1 text-sm">
                    <Checkbox
                      id={`bulk-label-${label.id}`}
                      checked={labelSelection.includes(label.id)}
                      onCheckedChange={(checked) =>
                        setLabelSelection((prev) => (checked === true ? [...prev, label.id] : prev.filter((id) => id !== label.id)))
                      }
                    />
                    {label.name}
                  </label>
                ))}
              </div>
              <DialogFooter>
                <Button type="button" disabled={busy} onClick={() => void runBulk({ labelIds: labelSelection })}>
                  {t("bulkApply")}
                </Button>
              </DialogFooter>
            </>
          ) : null}

          {dialog === "due" ? (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="bulk-due-date">{t("bulkDueDate")}</Label>
                <Input id="bulk-due-date" type="date" value={dueValue} onChange={(event) => setDueValue(event.target.value)} />
              </div>
              <DialogFooter>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => void runBulk({ dueDate: null })}>
                  {t("bulkClearField")}
                </Button>
                <Button type="button" disabled={busy || !dueValue} onClick={() => void runBulk({ dueDate: dueValue })}>
                  {t("bulkApply")}
                </Button>
              </DialogFooter>
            </>
          ) : null}

          {dialog === "custom" ? (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="bulk-custom-field">{t("bulkField")}</Label>
                <Select
                  value={customFieldId}
                  onValueChange={(value) => {
                    setCustomFieldId(value);
                    setCustomValue("");
                  }}
                >
                  <SelectTrigger id="bulk-custom-field" aria-label={t("bulkField")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {fields.map((field) => (
                      <SelectItem key={field.id} value={field.id}>
                        {field.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {activeField ? (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bulk-custom-value">{t("bulkValue")}</Label>
                  {activeField.kind === "select" && activeField.options ? (
                    <Select value={customValue} onValueChange={setCustomValue}>
                      <SelectTrigger id="bulk-custom-value" aria-label={t("bulkValue")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {activeField.options.map((option) => (
                          <SelectItem key={option} value={option}>
                            {option}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : activeField.kind === "user" ? (
                    <Select value={customValue} onValueChange={setCustomValue}>
                      <SelectTrigger id="bulk-custom-value" aria-label={t("bulkValue")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {people.map((person) => (
                          <SelectItem key={person.id} value={person.id}>
                            {person.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : activeField.kind === "checkbox" ? (
                    <Select value={customValue} onValueChange={setCustomValue}>
                      <SelectTrigger id="bulk-custom-value" aria-label={t("bulkValue")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="true">{t("bulkTrue")}</SelectItem>
                        <SelectItem value="false">{t("bulkFalse")}</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id="bulk-custom-value"
                      type={activeField.kind === "number" ? "number" : activeField.kind === "date" ? "date" : "text"}
                      value={customValue}
                      onChange={(event) => setCustomValue(event.target.value)}
                    />
                  )}
                </div>
              ) : null}
              <DialogFooter>
                <Button
                  type="button"
                  disabled={busy || !customValueValid}
                  onClick={() => void runBulk({ customFields: { [customFieldId]: parsedCustomValue() } })}
                >
                  {t("bulkApply")}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
