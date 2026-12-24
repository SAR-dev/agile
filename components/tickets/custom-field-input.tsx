"use client";

import * as React from "react";
import { AssigneePicker } from "@/components/tickets/pickers/entity-pickers";
import type { TicketPerson } from "@/components/tickets/pickers/types";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ProjectFieldView } from "@/lib/projects/fields";

/**
 * Editor for one custom field value. Text-like kinds commit on blur (so the
 * ticket page does not save per keystroke); choice kinds commit immediately.
 * `null` means unset.
 */
export function CustomFieldInput({
  field,
  value,
  people,
  disabled,
  onChange,
  id,
  ariaInvalid,
  ariaDescribedBy,
}: {
  field: ProjectFieldView;
  value: unknown;
  people: TicketPerson[];
  disabled?: boolean;
  /** Return false when the save failed so the typed text is preserved for a retry. */
  onChange: (value: unknown) => unknown;
  id?: string;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
}) {
  const [text, setText] = React.useState(() => (typeof value === "string" || typeof value === "number" ? String(value) : ""));
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    // A failed save keeps the user's text instead of snapping back to the
    // rolled-back server value.
    if (failed) return;
    setText(typeof value === "string" || typeof value === "number" ? String(value) : "");
  }, [value, failed]);

  const commitText = async () => {
    const trimmed = text.trim();
    const next = trimmed === "" ? null : text;
    const current = typeof value === "string" ? value : null;
    if (next === current) return;
    const saved = await onChange(next);
    setFailed(saved === false);
  };

  const commitNumber = async () => {
    const parsed = Number(text);
    const next = text.trim() === "" || Number.isNaN(parsed) ? null : parsed;
    const current = typeof value === "number" ? value : null;
    if (next === current) return;
    const saved = await onChange(next);
    setFailed(saved === false);
  };

  switch (field.kind) {
    case "text":
      return (
        <Input
          id={id}
          aria-invalid={ariaInvalid || undefined}
          aria-describedby={ariaDescribedBy}
          aria-label={field.label}
          value={text}
          disabled={disabled}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => void commitText()}
        />
      );
    case "number":
      return (
        <Input
          id={id}
          aria-invalid={ariaInvalid || undefined}
          aria-describedby={ariaDescribedBy}
          aria-label={field.label}
          type="number"
          inputMode="decimal"
          value={text}
          disabled={disabled}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => void commitNumber()}
        />
      );
    case "date":
      return (
        <Input
          id={id}
          aria-invalid={ariaInvalid || undefined}
          aria-describedby={ariaDescribedBy}
          aria-label={field.label}
          type="date"
          value={typeof value === "string" ? value : ""}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value || null)}
        />
      );
    case "checkbox":
      return (
        <Checkbox
          id={id}
          aria-invalid={ariaInvalid || undefined}
          aria-describedby={ariaDescribedBy}
          aria-label={field.label}
          checked={value === true}
          disabled={disabled}
          onCheckedChange={(checked) => onChange(checked === true)}
        />
      );
    case "user":
      return (
        <AssigneePicker
          id={id}
          ariaInvalid={ariaInvalid}
          ariaDescribedBy={ariaDescribedBy}
          users={people}
          value={typeof value === "string" ? value : ""}
          onValueChange={(next) => onChange(next || null)}
          className="w-full border border-border"
        />
      );
    case "select":
      return (
        <Select value={typeof value === "string" ? value : undefined} disabled={disabled} onValueChange={(next) => onChange(next || null)}>
          <SelectTrigger
            id={id}
            aria-invalid={ariaInvalid || undefined}
            aria-describedby={ariaDescribedBy}
            aria-label={field.label}
            className="w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(field.options ?? []).map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
  }
}
