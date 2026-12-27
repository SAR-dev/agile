"use client";

import { FileText, Ticket, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { searchReferencesAction } from "@/app/actions/project-chat";
import type { ChatReference } from "@/lib/ai/reference-types";
import { cn } from "@/lib/utils";

/**
 * The `@query` being typed just before the caret. An `@` inside a word (an email
 * address) does not count; Japanese text needs no space before it.
 */
export function mentionAt(text: string, caret: number): { start: number; query: string } | null {
  const match = /(^|[^A-Za-z0-9._-])[@＠]([^@＠\n]{0,50})$/.exec(text.slice(0, caret));
  if (!match || /^\s/.test(match[2] ?? "")) return null;
  return { start: match.index + (match[1] ?? "").length, query: match[2] ?? "" };
}

/** Results for the picker, debounced; `null` while loading. */
export function useReferenceSearch(ws: string, projectKey: string | null, query: string | null): ChatReference[] | null {
  const [state, setState] = React.useState<{ query: string; results: ChatReference[] } | null>(null);
  React.useEffect(() => {
    if (query === null) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void searchReferencesAction({ ws, projectKey, query })
        .then((result) => {
          if (!cancelled) setState({ query, results: result.ok ? result.data : [] });
        })
        .catch(() => {
          if (!cancelled) setState({ query, results: [] });
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ws, projectKey, query]);
  return query !== null && state?.query === query ? state.results : null;
}

function KindIcon({ kind }: { kind: ChatReference["kind"] }) {
  const Icon = kind === "ticket" ? Ticket : FileText;
  return <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />;
}

export function ReferencePicker({
  id,
  results,
  active,
  onPick,
}: {
  id: string;
  results: ChatReference[] | null;
  active: number;
  onPick: (reference: ChatReference) => void;
}) {
  const t = useTranslations("projectChat");
  return (
    <div className="absolute inset-x-3 bottom-full z-20 mb-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md sm:inset-x-4">
      {results === null || results.length === 0 ? (
        <p role="status" className="px-2 py-1.5 text-xs text-muted-foreground">
          {t(results === null ? "referencesSearching" : "referencesNone")}
        </p>
      ) : (
        <div id={id} role="listbox" aria-label={t("addReference")}>
          {results.map((reference, index) => (
            <button
              key={reference.id}
              id={`${id}-${index}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={index === active}
              // Keeps the caret in the message box.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick(reference)}
              className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm", index === active && "bg-muted")}
            >
              <KindIcon kind={reference.kind} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{reference.label}</span>
                <span className="block truncate text-xs text-muted-foreground">{reference.detail}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReferenceChips({
  references,
  onRemove,
  disabled = false,
}: {
  references: ChatReference[];
  onRemove: (reference: ChatReference) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("projectChat");
  if (references.length === 0) return null;
  return (
    <ul aria-label={t("references")} className="flex flex-wrap gap-1.5 px-1 pb-1.5">
      {references.map((reference) => (
        <li key={reference.id} className="flex max-w-full items-center gap-1 rounded-md bg-muted py-0.5 pr-1 pl-2 text-xs">
          <KindIcon kind={reference.kind} />
          <span className="max-w-48 truncate" title={reference.detail}>
            {reference.label}
          </span>
          <button
            type="button"
            aria-label={t("removeReference", { name: reference.label })}
            disabled={disabled}
            onClick={() => onRemove(reference)}
            className="rounded p-0.5 hover:bg-background disabled:opacity-50"
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function UsedReferences({ references, workspaceSlug }: { references: ChatReference[]; workspaceSlug: string }) {
  const t = useTranslations("projectChat");
  return (
    <p className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <span>{t("references")}:</span>
      {references.map((reference) => (
        <Link key={reference.id} href={`/w/${workspaceSlug}/${reference.path}`} className="underline underline-offset-2">
          {reference.label}
        </Link>
      ))}
    </p>
  );
}
