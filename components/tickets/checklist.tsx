"use client";

import { ArrowDown, ArrowUp, ListChecks, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { checklistProgress } from "@/lib/capacity";
import { cn } from "@/lib/utils";

export type ChecklistItem = {
  id: string;
  label: string;
  done: boolean;
};

type ChecklistProps = {
  title?: string;
  items?: ChecklistItem[];
  onToggle?: (id: string, done: boolean) => void;
  /** Return false to keep the draft (add failed). */
  onAdd?: (label: string) => unknown;
  /** Return false to stay in edit mode (save failed). */
  onEdit?: (id: string, label: string) => unknown;
  onRemove?: (id: string) => void;
  onMove?: (id: string, direction: "up" | "down") => void;
  disabled?: boolean;
  /** Focus the add field when this turns true (the person just opened the empty section). */
  focusAdd?: boolean;
  /** Drops the title and card frame when a surrounding section already provides them. */
  embedded?: boolean;
  /** `false` hides the add field until the surrounding section asks for it. */
  adding?: boolean;
  /** Shows a Cancel button (and lets the section close the add field). */
  onCancel?: () => void;
  className?: string;
};

/** Structured checklist items (acceptance criteria / definition of done), distinct from subtasks (Wave 0). */
function Checklist({
  title,
  items = [],
  onToggle,
  onAdd,
  onEdit,
  onRemove,
  onMove,
  disabled,
  focusAdd,
  embedded,
  adding = true,
  onCancel,
  className,
}: ChecklistProps) {
  const t = useTranslations("sharedUi.checklist");
  const [draft, setDraft] = React.useState("");
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editValue, setEditValue] = React.useState("");
  const progress = checklistProgress(items);

  const [pending, setPending] = React.useState(false);
  const addRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (focusAdd) addRef.current?.focus();
  }, [focusAdd]);

  const submitAdd = async () => {
    const label = draft.trim();
    if (!label || pending) return;
    setPending(true);
    try {
      const saved = await onAdd?.(label);
      if (saved !== false) setDraft("");
    } finally {
      setPending(false);
    }
  };

  const submitEdit = async (id: string) => {
    const label = editValue.trim();
    if (!label || pending) {
      setEditingId(null);
      return;
    }
    setPending(true);
    try {
      const saved = await onEdit?.(id, label);
      if (saved !== false) setEditingId(null);
    } finally {
      setPending(false);
    }
  };

  return (
    <div data-slot="checklist" className={cn("flex flex-col gap-2", !embedded && "rounded-lg border border-border bg-card p-3", className)}>
      {embedded ? null : (
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">{title ?? t("title")}</span>
          <span className="text-xs text-muted-foreground">{t("progress", { done: progress.done, total: progress.total })}</span>
        </div>
      )}

      {items.length === 0 ? (
        embedded ? null : (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        )
      ) : (
        <ul className="flex flex-col gap-1">
          {items.map((item, index) => (
            <li key={item.id} className="flex items-center gap-2">
              <Checkbox
                id={`checklist-${item.id}`}
                checked={item.done}
                disabled={disabled}
                aria-label={item.label}
                onCheckedChange={(checked) => onToggle?.(item.id, checked === true)}
              />
              {editingId === item.id ? (
                <Input
                  aria-label={t("edit")}
                  value={editValue}
                  disabled={disabled || pending}
                  className="h-7 flex-1"
                  onChange={(event) => setEditValue(event.target.value)}
                  onBlur={() => void submitEdit(item.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void submitEdit(item.id);
                    if (event.key === "Escape") setEditingId(null);
                  }}
                />
              ) : (
                <Label
                  htmlFor={`checklist-${item.id}`}
                  className={cn("min-w-0 flex-1 cursor-text truncate font-normal", item.done && "text-muted-foreground line-through")}
                  // With an edit handler, a label click must not toggle the
                  // checkbox: the toggle's busy state would disable controls
                  // before the double-click edit could open. Toggling stays
                  // available on the checkbox itself.
                  onClick={onEdit ? (event) => event.preventDefault() : undefined}
                  onDoubleClick={() => {
                    if (onEdit && !disabled) {
                      setEditingId(item.id);
                      setEditValue(item.label);
                    }
                  }}
                >
                  {item.label}
                </Label>
              )}
              {onMove ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled || index === 0}
                    aria-label={t("moveUp")}
                    onClick={() => onMove(item.id, "up")}
                  >
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled || index === items.length - 1}
                    aria-label={t("moveDown")}
                    onClick={() => onMove(item.id, "down")}
                  >
                    <ArrowDown className="size-4" />
                  </Button>
                </>
              ) : null}
              {onRemove ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled}
                  aria-label={t("remove")}
                  onClick={() => onRemove(item.id)}
                >
                  <X className="size-4" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {onAdd && adding ? (
        <div data-add-form className="flex flex-col gap-2">
          <Input
            ref={addRef}
            aria-label={t("addPlaceholder")}
            placeholder={t("addPlaceholder")}
            value={draft}
            disabled={disabled || pending}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void submitAdd();
              }
            }}
          />
          <div className="flex justify-end gap-2">
            {onCancel ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => {
                  setDraft("");
                  onCancel();
                }}
              >
                {t("cancel")}
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              disabled={disabled || pending || !draft.trim()}
              aria-busy={pending || undefined}
              onClick={() => void submitAdd()}
            >
              {t("add")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** "n/m" rollup chip for cards and lists (Wave 0). */
function ChecklistProgressChip({ done, total, className }: { done: number; total: number; className?: string }) {
  const t = useTranslations("sharedUi.checklist");
  return (
    <Lozenge data-slot="checklist-progress-chip" className={className} role="img" aria-label={t("progress", { done, total })}>
      <ListChecks className="size-3" aria-hidden="true" />
      <span aria-hidden="true">
        {done}/{total}
      </span>
    </Lozenge>
  );
}

export type { ChecklistProps };
export { Checklist, ChecklistProgressChip };
