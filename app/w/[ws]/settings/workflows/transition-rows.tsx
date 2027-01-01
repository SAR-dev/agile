"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { TransitionConditions, WorkflowEdge } from "@/lib/workspaces/workflow-conditions";
import { setConditions, type WorkflowDraft } from "@/lib/workspaces/workflow-draft";
import { ConditionDialog, type Person } from "./condition-dialog";
import type { StatusOption } from "./status-rows";

/** Every transition, with its conditions in words and a button to change them. */
export function TransitionRows({
  draft,
  statuses,
  people,
  disabled,
  onChange,
}: {
  draft: WorkflowDraft;
  statuses: StatusOption[];
  people: Person[];
  disabled: boolean;
  onChange: (draft: WorkflowDraft) => void;
}) {
  const t = useTranslations("workflows");
  const [editing, setEditing] = React.useState<WorkflowEdge | null>(null);
  const order = new Map(statuses.map((status, index) => [status.id, index]));
  const name = (id: string | null) => (id === null ? t("anyStatus") : (statuses.find((status) => status.id === id)?.name ?? ""));
  const label = (edge: WorkflowEdge) => t("transition", { from: name(edge.fromStatusId), to: name(edge.toStatusId) });
  const at = (id: string | null) => (id === null ? -1 : (order.get(id) ?? 0));
  const edges = draft.transitions
    .filter((edge) => order.has(edge.toStatusId) && (edge.fromStatusId === null || order.has(edge.fromStatusId)))
    .sort((a, b) => at(a.fromStatusId) - at(b.fromStatusId) || at(a.toStatusId) - at(b.toStatusId));

  const summary = ({ who, must, after }: TransitionConditions) => {
    const parts: string[] = [];
    if (who?.length) parts.push(t("summaryWho", { who: who.map((actor) => t(`actor.${actor}`)).join(", ") }));
    const needed = (must?.requiredFields ?? []).map((field) => t(`field.${field}`));
    if (must?.subtasksDone) needed.push(t("subtasksDone"));
    if (needed.length) parts.push(t("summaryMust", { items: needed.join(", ") }));
    if (after?.some((action) => action.type === "assign")) parts.push(t("summaryAssign"));
    if (after?.some((action) => action.type === "add_comment")) parts.push(t("summaryComment"));
    return parts;
  };

  if (edges.length === 0) return <p className="text-sm text-muted-foreground">{t("noTransitions")}</p>;

  return (
    <>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {edges.map((edge) => {
          const parts = summary(edge.conditions);
          return (
            <li key={`${edge.fromStatusId}:${edge.toStatusId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
              <div className="mr-auto min-w-0">
                <p className="text-sm font-medium">{label(edge)}</p>
                {parts.map((part) => (
                  <p key={part} className="text-xs text-muted-foreground">
                    {part}
                  </p>
                ))}
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={disabled}
                aria-label={t(parts.length ? "editConditionFor" : "addConditionFor", { transition: label(edge) })}
                onClick={() => setEditing(edge)}
              >
                {t(parts.length ? "editCondition" : "addCondition")}
              </Button>
            </li>
          );
        })}
      </ul>
      {editing ? (
        <ConditionDialog
          title={label(editing)}
          initial={editing.conditions}
          people={people}
          onCancel={() => setEditing(null)}
          onApply={(conditions) => {
            onChange(setConditions(draft, editing.fromStatusId, editing.toStatusId, conditions));
            setEditing(null);
          }}
        />
      ) : null}
    </>
  );
}
