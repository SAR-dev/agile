"use client";

import { useTranslations } from "next-intl";
import { type ChangeEvent, type KeyboardEvent, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Tallest the field grows (about seven lines) before it scrolls. */
const MAX_HEIGHT = 144;

/** A title is one line however it wraps: pasted or dictated line breaks become single spaces. */
export function toSingleLine(value: string): string {
  return value.replace(/\s*[\r\n]+\s*/g, " ");
}

type InlineCreateRowProps = {
  placeholder?: string;
  projectKey?: string;
  /** Return (or resolve to) `false` when creating failed so the typed title is kept; anything else clears the field. */
  onCreate?: (title: string) => unknown;
  /** Adds a "More options" button that hands the typed title over to the full create dialog. */
  onMoreOptions?: (title: string) => void;
  onCancel?: () => void;
  className?: string;
};

/**
 * Always-visible title field for creating an ticket in one step. It shows one line, grows as the
 * title wraps and scrolls past a maximum height. Enter creates (never a newline), Escape clears.
 */
function InlineCreateRow({ placeholder, onCreate, onMoreOptions, onCancel, className }: InlineCreateRowProps) {
  const t = useTranslations("board");
  const hintId = useId();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const refocus = useRef(false);
  const [title, setTitle] = useState("");
  const [pending, setPending] = useState(false);

  const resize = useCallback(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = "auto";
    const needed = field.scrollHeight + (field.offsetHeight - field.clientHeight);
    field.style.height = `${Math.min(needed, MAX_HEIGHT)}px`;
    field.style.overflowY = needed > MAX_HEIGHT ? "auto" : "hidden";
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure whenever the text changes
  useLayoutEffect(resize, [title, resize]);

  useEffect(() => {
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [resize]);

  // A disabled field drops focus, so hand it back once saving has finished.
  useEffect(() => {
    if (pending || !refocus.current) return;
    refocus.current = false;
    fieldRef.current?.focus();
  }, [pending]);

  const submit = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed || pending || !onCreate) return;
    setPending(true);
    refocus.current = true;
    let created = true;
    try {
      created = (await onCreate(trimmed)) !== false;
    } catch {
      created = false;
    }
    if (created) setTitle("");
    setPending(false);
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const value = toSingleLine(event.target.value);
    const inputType = (event.nativeEvent as InputEvent).inputType;
    // Soft keyboards that send no Enter keydown still report the key as a line-break input.
    if (inputType === "insertLineBreak" || inputType === "insertParagraph") {
      void submit(value);
      return;
    }
    setTitle(value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // While an IME is composing (Japanese input) Enter confirms the conversion, not the form.
    // Safari reports that confirming Enter after composition ended, with keyCode 229.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      event.preventDefault();
      void submit(title);
    } else if (event.key === "Escape") {
      setTitle("");
      event.currentTarget.blur();
    }
  };

  const openFullDialog = () => {
    const typed = title.trim();
    setTitle("");
    onMoreOptions?.(typed);
  };

  return (
    <div data-slot="inline-create-row" className={cn("flex flex-col gap-1", className)}>
      <div className="relative">
        <Textarea
          ref={fieldRef}
          rows={1}
          value={title}
          disabled={pending}
          enterKeyHint="send"
          autoComplete="off"
          aria-label={t("newTicketTitle")}
          aria-describedby={hintId}
          placeholder={placeholder ?? t("ticketTitlePlaceholder")}
          className="min-h-0 resize-none overflow-hidden leading-5"
          onChange={handleChange}
          onKeyDown={handleKeyDown}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={hintId} className="text-xs text-muted-foreground">
          {onCancel ? t("composerHintCancel") : t("composerHint")}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {onMoreOptions ? (
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={openFullDialog}>
              {t("moreOptions")}
            </Button>
          ) : null}
          {onCancel ? (
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={onCancel}>
              {t("cancel")}
            </Button>
          ) : null}
          <Button type="button" size="sm" disabled={pending || !title.trim()} onClick={() => void submit(title)}>
            {t("createSubmit")}
          </Button>
        </div>
      </div>
    </div>
  );
}

export type { InlineCreateRowProps };
export { InlineCreateRow };
