"use client";

import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type EditableCellKind = "text" | "select" | "date" | "user";

type EditableCellProps = {
  /** Display value. */
  value: string;
  /** Editor value when editing; defaults to `value`. */
  editValue?: string;
  kind?: EditableCellKind;
  /** Options for select/user editors. */
  options?: { value: string; label: string }[];
  onSave?: (value: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
};

/** Table cell that switches to an inline editor on click or Enter (Wave 0). Escape cancels. */
function EditableCell({ value, editValue, kind = "text", options = [], onSave, disabled, ariaLabel, className }: EditableCellProps) {
  const t = useTranslations("wave0.editableCell");
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(editValue ?? value);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const cellRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const start = () => {
    if (disabled) return;
    setDraft(editValue ?? value);
    setEditing(true);
  };
  /** Close the editor and return focus to the cell button (keyboard users must not be dropped on <body>). */
  const close = () => {
    setEditing(false);
    requestAnimationFrame(() => cellRef.current?.focus());
  };
  const save = () => {
    onSave?.(draft);
    close();
  };
  const cancel = () => {
    setDraft(editValue ?? value);
    close();
  };

  if (!editing) {
    return (
      <button
        ref={cellRef}
        type="button"
        data-slot="editable-cell"
        disabled={disabled}
        aria-label={ariaLabel ?? `${t("edit")}: ${value}`}
        onClick={start}
        className={cn(
          "flex h-7 max-w-full items-center rounded-md px-1.5 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
      >
        <span className="truncate">{value}</span>
      </button>
    );
  }

  return (
    <span data-slot="editable-cell-editor" className="flex items-center gap-1">
      {kind === "select" || kind === "user" ? (
        <Select
          value={draft || undefined}
          onValueChange={setDraft}
          disabled={disabled}
          onOpenChange={(open) => {
            if (!open) cancel();
          }}
        >
          <SelectTrigger aria-label={ariaLabel ?? `${t("edit")}: ${value}`} className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input
          ref={inputRef}
          aria-label={ariaLabel ?? `${t("edit")}: ${value}`}
          type={kind === "date" ? "date" : "text"}
          value={draft}
          disabled={disabled}
          className="w-36"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") save();
            if (event.key === "Escape") cancel();
          }}
        />
      )}
      <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} aria-label={t("save")} onClick={save}>
        <Check className="size-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} aria-label={t("cancel")} onClick={cancel}>
        <X className="size-4" />
      </Button>
    </span>
  );
}

export type { EditableCellProps };
export { EditableCell };
