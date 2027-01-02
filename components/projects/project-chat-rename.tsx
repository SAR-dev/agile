"use client";

import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cleanChatTitle, MAX_CHAT_TITLE_LENGTH } from "@/lib/ai/chat-limits";
import { useProjectChat } from "./project-chat-provider";

type Props = { chatId: string; title: string; onDone: () => void };

/** Inline title field. Enter saves, Escape cancels. */
export function ProjectChatRename({ chatId, title, onDone }: Props) {
  const t = useTranslations("projectChat");
  const tc = useTranslations("common");
  const { renameChat } = useProjectChat();
  const [value, setValue] = React.useState(title);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    // After a closing menu has finished handing focus around.
    const frame = requestAnimationFrame(() => inputRef.current?.select());
    inputRef.current?.focus();
    return () => cancelAnimationFrame(frame);
  }, []);

  const save = async () => {
    const next = cleanChatTitle(value);
    if (!next || saving) return;
    if (next === title) return onDone();
    setSaving(true);
    setError(null);
    const result = await renameChat(chatId, next);
    setSaving(false);
    if (result.ok) onDone();
    else setError(result.message ?? t("renameError"));
  };

  return (
    <form
      className="flex w-full min-w-0 flex-col gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex items-center gap-1">
        <Input
          ref={inputRef}
          className="h-7"
          aria-label={t("chatTitle")}
          value={value}
          maxLength={MAX_CHAT_TITLE_LENGTH}
          readOnly={saving}
          // The panel reads this so Escape cancels the rename, not the panel.
          data-picker-open
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            const composing = event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229;
            // Confirming or cancelling an IME conversion belongs to the conversion.
            if (composing && (event.key === "Enter" || event.key === "Escape")) {
              if (event.key === "Enter") event.preventDefault();
              return;
            }
            if (event.key === "Escape") {
              event.preventDefault();
              onDone();
            }
          }}
        />
        <Button type="submit" variant="ghost" size="icon-sm" aria-label={t("saveTitle")} disabled={saving || !value.trim()}>
          <Check className="size-4" aria-hidden="true" />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={tc("cancel")} onClick={onDone}>
          <X className="size-4" aria-hidden="true" />
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
