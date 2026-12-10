"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type InlineCreateRowProps = {
  placeholder?: string;
  projectKey?: string;
  onCreate?: (title: string) => void;
  className?: string;
};

/** Dashed placeholder that turns into a titled input; Enter creates, Escape cancels. */
function InlineCreateRow({ placeholder, projectKey = "ENG", onCreate, className }: InlineCreateRowProps) {
  const t = useTranslations("board");
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");

  const cancel = () => {
    setTitle("");
    setEditing(false);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    onCreate?.(trimmed);
    cancel();
  };

  if (!editing) {
    return (
      <Button
        data-slot="inline-create-row"
        variant="ghost"
        size="sm"
        onClick={() => setEditing(true)}
        className={cn("h-8 w-full justify-center border border-dashed border-border-strong text-muted-foreground", className)}
      >
        {t("create")}
      </Button>
    );
  }

  return (
    <form data-slot="inline-create-row" onSubmit={submit} className={cn("flex items-center gap-2", className)}>
      <span className="font-mono text-xs text-muted-foreground">{projectKey}</span>
      <Input
        autoFocus
        aria-label={t("newIssueTitle")}
        placeholder={placeholder ?? t("issueTitlePlaceholder")}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") cancel();
        }}
      />
      <Button size="sm" type="submit" disabled={!title.trim()}>
        {t("createIssue")}
      </Button>
      <Button size="sm" type="button" variant="ghost" onClick={cancel}>
        {t("cancel")}
      </Button>
    </form>
  );
}

export type { InlineCreateRowProps };
export { InlineCreateRow };
