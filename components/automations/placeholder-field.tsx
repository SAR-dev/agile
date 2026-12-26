"use client";

import { Braces } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input, Textarea } from "@/components/ui/input";
import {
  hasPlaceholders,
  PLACEHOLDERS,
  type Placeholder,
  type PlaceholderValues,
  placeholderToken,
  renderPlaceholders,
  unknownPlaceholders,
} from "@/lib/automations/placeholders";
import { todayISO } from "@/lib/format/date";

const NAME_KEYS = {
  "ticket.key": "ticketKey",
  "ticket.title": "ticketTitle",
  "ticket.status": "ticketStatus",
  "ticket.priority": "ticketPriority",
  "reporter.name": "reporterName",
  "assignee.name": "assigneeName",
  "actor.name": "actorName",
  today: "today",
} as const satisfies Record<Placeholder, string>;

/** A rule text with an insert menu and, once it uses a placeholder, a preview with sample values. */
export function PlaceholderField({
  label,
  value,
  multiline,
  maxLength,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  multiline?: boolean | undefined;
  maxLength: number;
  disabled?: boolean | undefined;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("sharedUi.condition");
  const control = React.useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  /** Where the cursor goes after an insert, once the menu has closed. */
  const caret = React.useRef<number | null>(null);
  const Control = multiline ? Textarea : Input;
  const unknown = unknownPlaceholders(value);

  const insert = (name: Placeholder) => {
    const token = placeholderToken(name);
    const start = control.current?.selectionStart ?? value.length;
    const end = control.current?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + token + value.slice(end);
    if (next.length > maxLength) return;
    caret.current = start + token.length;
    onChange(next);
  };

  const sample = (): PlaceholderValues => ({
    "ticket.key": "ENG-12",
    "ticket.title": t("placeholderSample.title"),
    "ticket.status": t("placeholderSample.status"),
    "ticket.priority": t("placeholderSample.priority"),
    "reporter.name": t("placeholderSample.reporter"),
    "assignee.name": t("placeholderSample.assignee"),
    "actor.name": t("placeholderSample.actor"),
    today: todayISO(),
  });

  return (
    <span className="grid min-w-0 gap-1">
      <span className="flex items-start gap-1">
        <Control
          ref={control}
          aria-label={label}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          className="min-w-0 flex-1"
          onChange={(event) => onChange(event.target.value)}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} aria-label={t("insertPlaceholder")}>
              <Braces className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(event) => {
              if (caret.current === null) return;
              event.preventDefault();
              control.current?.focus();
              control.current?.setSelectionRange(caret.current, caret.current);
              caret.current = null;
            }}
          >
            {PLACEHOLDERS.map((name) => (
              <DropdownMenuItem key={name} className="justify-between gap-4" onSelect={() => insert(name)}>
                <span>{t(`placeholderNames.${NAME_KEYS[name]}`)}</span>
                <code className="font-mono text-xs text-muted-foreground">{placeholderToken(name)}</code>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
      {unknown.length > 0 ? (
        <span role="alert" className="text-xs text-destructive">
          {t("placeholderUnknown", { names: unknown.join(", ") })}
        </span>
      ) : hasPlaceholders(value) ? (
        <span className="text-xs break-words whitespace-pre-wrap text-muted-foreground">
          <span className="font-medium">{t("placeholderPreview")}: </span>
          {renderPlaceholders(value, sample(), "text", maxLength)}
        </span>
      ) : null}
    </span>
  );
}
