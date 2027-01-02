"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toSingleLine } from "@/lib/single-line";
import { cn } from "@/lib/utils";

type InlineTitleProps = {
  value: string;
  /** Return false to stay in edit mode with the draft intact (save failed). */
  onSave?: (value: string) => unknown;
  placeholder?: string;
  className?: string;
  /** Render the title inside an `h1` (full-page ticket view). */
  heading?: boolean;
  /** Docked panel: plain read-only title with no pencil or edit affordance. */
  readOnly?: boolean;
};

/** Title edited by double click, the pencil, or Enter/Space when focused. While editing, Enter saves, Escape cancels, blur saves. */
function InlineTitle({ value, onSave, placeholder, className, heading = false, readOnly = false }: InlineTitleProps) {
  const t = useTranslations("tickets");
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const [pending, setPending] = React.useState(false);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  React.useEffect(() => {
    const field = inputRef.current;
    if (!editing || !field) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }, [editing]);
  // Grow with the text, so a long title wraps as it does when read.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows the draft
  React.useLayoutEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [editing, draft]);

  const start = () => {
    setDraft(value);
    setEditing(true);
  };
  const commit = async () => {
    if (pending) return;
    const next = draft.trim();
    if (!next || next === value) {
      setEditing(false);
      return;
    }
    setPending(true);
    try {
      const saved = await onSave?.(next);
      if (saved !== false) setEditing(false);
    } finally {
      setPending(false);
    }
  };

  if (editing) {
    const field = (
      <textarea
        ref={inputRef}
        data-slot="inline-title-input"
        aria-label={t("ticketTitle")}
        aria-busy={pending || undefined}
        disabled={pending}
        rows={1}
        value={draft}
        placeholder={placeholder ?? t("ticketTitle")}
        onChange={(event) => setDraft(toSingleLine(event.target.value))}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          // Enter and Escape also confirm or cancel an IME conversion (Japanese input).
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            void commit();
          }
          if (event.key === "Escape") setEditing(false);
        }}
        className={cn(
          "-mx-1 block min-h-8 w-full resize-none overflow-hidden bg-transparent px-1 py-0.5 text-lg font-semibold outline-none focus-visible:outline-none",
          className,
        )}
      />
    );
    return heading ? <h1 className="contents">{field}</h1> : field;
  }

  if (readOnly) return <h2 className={cn("-mx-1 flex min-h-8 items-center px-1 text-lg font-semibold", className)}>{value}</h2>;

  const trigger = (
    <button
      type="button"
      data-slot="inline-title"
      aria-label={t("editTitle", { title: value })}
      title={t("editTitleHint")}
      onClick={(event) => {
        // `detail` is 0 for a keyboard press; a single mouse click only counts on the pencil.
        if (event.detail === 0 || (event.target as Element).closest("[data-slot='title-pencil']")) start();
      }}
      onDoubleClick={start}
      className={cn(
        "group -mx-1 flex min-h-8 w-full touch-manipulation items-center gap-2 rounded-md px-1 text-left text-lg font-semibold hover:bg-accent",
        className,
      )}
    >
      <span className="min-w-0 break-words">{value}</span>
      <Pencil
        data-slot="title-pencil"
        className="size-4 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
      />
    </button>
  );
  return heading ? <h1 className="contents">{trigger}</h1> : trigger;
}

export { InlineTitle };
