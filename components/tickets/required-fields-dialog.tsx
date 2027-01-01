"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { TransitionRequiredField } from "@/lib/workspaces/transition-required-fields";

/** The values typed in, shaped as the ticket update expects them. */
export type RequiredValues = {
  title?: string;
  description?: string;
  assigneeId?: string;
  startDate?: string;
  dueDate?: string;
  estimate?: number;
  labelIds?: string[];
};

type Props = {
  missing: TransitionRequiredField[];
  people: { id: string; name: string; deactivated?: boolean }[];
  labels: { id: string; name: string }[];
  busy?: boolean;
  onSubmit: (values: RequiredValues) => void;
  onCancel: () => void;
};

/** Asks for the fields a status move requires; the move and the values are then saved together. */
export function RequiredFieldsDialog({ missing, people, labels, busy, onSubmit, onCancel }: Props) {
  const t = useTranslations("tickets");
  const [text, setText] = useState<Partial<Record<TransitionRequiredField, string>>>({});
  const [labelIds, setLabelIds] = useState<string[]>([]);
  const value = (field: TransitionRequiredField) => text[field] ?? "";
  const set = (field: TransitionRequiredField, next: string) => setText((prev) => ({ ...prev, [field]: next }));
  const filled = missing.every((field) => (field === "labels" ? labelIds.length > 0 : value(field).trim() !== ""));

  const submit = () => {
    const values: RequiredValues = {};
    for (const field of missing) {
      if (field === "labels") values.labelIds = labelIds;
      else if (field === "estimate") values.estimate = Number(value(field));
      else values[field] = value(field).trim();
    }
    onSubmit(values);
  };

  const control = (field: TransitionRequiredField) => {
    const id = `required-${field}`;
    if (field === "assigneeId") {
      return (
        <Select value={value(field)} onValueChange={(next) => set(field, next)}>
          <SelectTrigger id={id} aria-label={t(`transitionField.${field}`)}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {people
              .filter((person) => !person.deactivated)
              .map((person) => (
                <SelectItem key={person.id} value={person.id}>
                  {person.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      );
    }
    if (field === "labels") {
      return (
        <div className="flex max-h-40 flex-col gap-1 overflow-y-auto">
          {labels.length === 0 ? <p className="text-xs text-muted-foreground">{t("requiredNoLabels")}</p> : null}
          {labels.map((label) => (
            <label key={label.id} htmlFor={`required-label-${label.id}`} className="flex h-8 items-center gap-2 px-1 text-sm">
              <Checkbox
                id={`required-label-${label.id}`}
                checked={labelIds.includes(label.id)}
                onCheckedChange={(checked) =>
                  setLabelIds((prev) => (checked === true ? [...prev, label.id] : prev.filter((item) => item !== label.id)))
                }
              />
              {label.name}
            </label>
          ))}
        </div>
      );
    }
    if (field === "description") {
      return (
        <textarea
          id={id}
          rows={4}
          maxLength={20000}
          value={value(field)}
          onChange={(event) => set(field, event.target.value)}
          className="rounded-lg border border-border bg-card p-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        />
      );
    }
    return (
      <Input
        id={id}
        type={field === "estimate" ? "number" : field === "title" ? "text" : "date"}
        min={field === "estimate" ? 0 : undefined}
        value={value(field)}
        onChange={(event) => set(field, event.target.value)}
      />
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onCancel()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("requiredTitle")}</DialogTitle>
          <DialogDescription>{t("requiredBody")}</DialogDescription>
        </DialogHeader>
        {missing.map((field) => (
          <div key={field} className="flex flex-col gap-1.5">
            <Label htmlFor={field === "labels" ? undefined : `required-${field}`}>{t(`transitionField.${field}`)}</Label>
            {control(field)}
          </div>
        ))}
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button type="button" disabled={busy || !filled} aria-busy={busy || undefined} onClick={submit}>
            {t("requiredSubmit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
