"use client";

import * as React from "react";
import { AssigneePicker } from "@/components/issues/pickers/entity-pickers";
import type { IssuePerson } from "@/components/issues/pickers/types";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ProjectFieldView } from "@/lib/projects/fields";

/**
 * Editor for one custom field value. Text-like kinds commit on blur (so the
 * issue page does not save per keystroke); choice kinds commit immediately.
 * `null` means unset.
 */
export function CustomFieldInput({
  field,
  value,
  people,
  disabled,
  onChange,
}: {
  field: ProjectFieldView;
  value: unknown;
  people: IssuePerson[];
  disabled?: boolean;
  onChange: (value: unknown) => void;
}) {
  const [text, setText] = React.useState(() => (typeof value === "string" || typeof value === "number" ? String(value) : ""));
  React.useEffect(() => {
    setText(typeof value === "string" || typeof value === "number" ? String(value) : "");
  }, [value]);

  switch (field.kind) {
    case "text":
      return (
        <Input
          aria-label={field.label}
          value={text}
          disabled={disabled}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => {
            const trimmed = text.trim();
            onChange(trimmed === "" ? null : text);
          }}
        />
      );
    case "number":
      return (
        <Input
          aria-label={field.label}
          type="number"
          inputMode="decimal"
          value={text}
          disabled={disabled}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => {
            const parsed = Number(text);
            onChange(text.trim() === "" || Number.isNaN(parsed) ? null : parsed);
          }}
        />
      );
    case "date":
      return (
        <Input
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
          aria-label={field.label}
          checked={value === true}
          disabled={disabled}
          onCheckedChange={(checked) => onChange(checked === true)}
        />
      );
    case "user":
      return (
        <AssigneePicker
          users={people}
          value={typeof value === "string" ? value : ""}
          onValueChange={(next) => onChange(next || null)}
          className="w-full border border-border"
        />
      );
    case "select":
      return (
        <Select value={typeof value === "string" ? value : undefined} disabled={disabled} onValueChange={(next) => onChange(next || null)}>
          <SelectTrigger aria-label={field.label} className="w-full">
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
