"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { cn } from "@/lib/utils";

type InlineTitleProps = {
  value: string;
  onSave?: (value: string) => void;
  placeholder?: string;
  className?: string;
  /** Render the title inside an `h1` (full-page issue view). */
  heading?: boolean;
};

/** Click-to-edit title. Enter saves, Escape cancels, blur saves. */
function InlineTitle({ value, onSave, placeholder, className, heading = false }: InlineTitleProps) {
  const t = useTranslations("issues");
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const inputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const start = () => {
    setDraft(value);
    setEditing(true);
  };
  const commit = () => {
    const next = draft.trim();
    if (next && next !== value) onSave?.(next);
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        data-slot="inline-title-input"
        aria-label={t("issueTitle")}
        value={draft}
        placeholder={placeholder ?? t("issueTitle")}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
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
      onClick={start}
      className={cn(
        "group -mx-1 flex min-h-8 w-full items-center gap-2 rounded-md px-1 text-left text-lg font-semibold hover:bg-accent",
        className,
      )}
    >
      <span className="min-w-0 break-words">{value}</span>
      <Pencil className="size-4 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
    </button>
  );
  return heading ? <h1 className="contents">{trigger}</h1> : trigger;
}

export { InlineTitle };
