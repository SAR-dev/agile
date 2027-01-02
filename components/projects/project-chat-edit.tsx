"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { MAX_QUESTION_CHARS } from "@/lib/ai/chat-limits";

type Props = { text: string; onSave: (text: string) => void; onCancel: () => void };

/** Rewrites the latest question. Enter sends, Shift + Enter breaks the line, Escape cancels. */
export function ProjectChatEdit({ text, onSave, onCancel }: Props) {
  const t = useTranslations("projectChat");
  const tc = useTranslations("common");
  const [value, setValue] = React.useState(text);
  const fieldRef = React.useRef<HTMLTextAreaElement>(null);
  const noteId = React.useId();

  React.useEffect(() => {
    const el = fieldRef.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const save = () => {
    const next = value.trim();
    if (!next) return;
    // Nothing changed, so the answer on screen still fits.
    if (next === text.trim()) onCancel();
    else onSave(next);
  };

  return (
    <div className="flex w-full flex-col gap-1.5">
      <Textarea
        ref={fieldRef}
        aria-label={t("editQuestion")}
        aria-describedby={noteId}
        // The panel reads this so Escape cancels the edit, not the panel.
        data-picker-open
        maxLength={MAX_QUESTION_CHARS}
        rows={3}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          // Confirming or cancelling an IME conversion belongs to the conversion.
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          } else if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            save();
          }
        }}
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <p id={noteId} className="mr-auto text-xs text-muted-foreground">
          {t("editNote")}
        </p>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {tc("cancel")}
        </Button>
        <Button type="button" size="sm" disabled={!value.trim()} onClick={save}>
          {t("send")}
        </Button>
      </div>
    </div>
  );
}
