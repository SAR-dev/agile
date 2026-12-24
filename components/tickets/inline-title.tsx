"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { cn } from "@/lib/utils";

type InlineTitleProps = {
  value: string;
  /** Return false to stay in edit mode with the draft intact (save failed). */
  onSave?: (value: string) => unknown;
  placeholder?: string;
  className?: string;
  /** Render the title inside an `h1` (full-page ticket view). */
  heading?: boolean;
};

/** Title edited by double click, the pencil, or Enter/Space when focused. While editing, Enter saves, Escape cancels, blur saves. */
function InlineTitle({ value, onSave, placeholder, className, heading = false }: InlineTitleProps) {
  const t = useTranslations("tickets");
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const [pending, setPending] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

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
    return (
      <input
        ref={inputRef}
        data-slot="inline-title-input"
        aria-label={t("ticketTitle")}
        aria-busy={pending || undefined}
        disabled={pending}
        value={draft}
        placeholder={placeholder ?? t("ticketTitle")}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === "Enter") void commit();
          if (event.key === "Escape") setEditing(false);
        }}
        className={cn(
          "h-8 w-full rounded-lg border border-border bg-card px-2 text-lg font-semibold outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/25",
          className,
        )}
      />
    );
  }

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
