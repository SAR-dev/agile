"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TRANSITION_REQUIRED_FIELDS } from "@/lib/workspaces/transition-required-fields";
import { TRANSITION_ACTORS, type TransitionConditions } from "@/lib/workspaces/workflow-conditions";
import { tidyConditions } from "@/lib/workspaces/workflow-draft";

export type Person = { id: string; name: string };

const NOBODY = "nobody";

function Check({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <span className="flex items-center gap-1.5">
      <Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </span>
  );
}

const toggled = <T,>(list: readonly T[], value: T, on: boolean) => (on ? [...list, value] : list.filter((item) => item !== value));

/** The three condition groups of one transition. Applying changes the draft; Save stores it. */
export function ConditionDialog({
  title,
  initial,
  people,
  onApply,
  onCancel,
}: {
  title: string;
  initial: TransitionConditions;
  people: Person[];
  onApply: (conditions: TransitionConditions) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("workflows");
  const [who, setWho] = React.useState(initial.who ?? []);
  const [fields, setFields] = React.useState(initial.must?.requiredFields ?? []);
  const [subtasks, setSubtasks] = React.useState(initial.must?.subtasksDone ?? false);
  const assignAction = initial.after?.find((action) => action.type === "assign");
  const commentAction = initial.after?.find((action) => action.type === "add_comment");
  const [assignee, setAssignee] = React.useState<string>(assignAction?.assigneeId ?? NOBODY);
  const [comment, setComment] = React.useState(commentAction?.body ?? "");
  // Someone who has since left stays selectable, so applying does not silently drop them.
  const departed = assignee !== NOBODY && assignee !== "reporter" && !people.some((person) => person.id === assignee);

  const apply = () => {
    const after: NonNullable<TransitionConditions["after"]> = [];
    if (assignee !== NOBODY) after.push({ type: "assign", assigneeId: assignee });
    if (comment.trim()) after.push({ type: "add_comment", body: comment.trim() });
    onApply(tidyConditions({ who, must: { requiredFields: fields, subtasksDone: subtasks }, after }));
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t("conditionsHint")}</DialogDescription>
        </DialogHeader>

        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-1 text-sm font-semibold">{t("whoTitle")}</legend>
          <p className="text-xs text-muted-foreground">{t("whoHint")}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {TRANSITION_ACTORS.map((actor) => (
              <Check
                key={actor}
                id={`who-${actor}`}
                label={t(`actor.${actor}`)}
                checked={who.includes(actor)}
                onChange={(on) => setWho(toggled(who, actor, on))}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-1 text-sm font-semibold">{t("mustTitle")}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {TRANSITION_REQUIRED_FIELDS.map((field) => (
              <Check
                key={field}
                id={`must-${field}`}
                label={t(`field.${field}`)}
                checked={fields.includes(field)}
                onChange={(on) => setFields(toggled(fields, field, on))}
              />
            ))}
          </div>
          <Check id="must-subtasks" label={t("subtasksDone")} checked={subtasks} onChange={setSubtasks} />
        </fieldset>

        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-1 text-sm font-semibold">{t("afterTitle")}</legend>
          <div className="grid gap-1.5">
            <Label htmlFor="after-assign">{t("afterAssign")}</Label>
            <Select value={assignee} onValueChange={setAssignee}>
              <SelectTrigger id="after-assign" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NOBODY}>{t("afterAssignNone")}</SelectItem>
                <SelectItem value="reporter">{t("actor.reporter")}</SelectItem>
                {departed ? <SelectItem value={assignee}>{t("departed")}</SelectItem> : null}
                {people.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="after-comment">{t("afterComment")}</Label>
            <Textarea id="after-comment" rows={3} maxLength={10000} value={comment} onChange={(event) => setComment(event.target.value)} />
          </div>
        </fieldset>

        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button type="button" onClick={apply}>
            {t("applyConditions")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
