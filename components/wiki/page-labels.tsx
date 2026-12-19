"use client";

import { Plus, Tag, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addPageLabelAction, removePageLabelAction } from "@/app/actions/wiki-pages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { lozengeVariants } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";
import { labelProblem, MAX_LABEL_LENGTH, MAX_PAGE_LABELS, normalizeLabel } from "@/lib/wiki/label-format";

type PageLabelsProps = {
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  /** Space route, e.g. `/w/acme/wiki/ENG`; labels link to its browse view. */
  base: string;
  labels: string[];
  canEdit: boolean;
};

/** Labels of one page: chips that open the space's label view, plus add and remove for editors. */
export function PageLabels({ workspaceId, spaceKey, pageId, base, labels: initial, canEdit }: PageLabelsProps) {
  const t = useTranslations("wikiPage");
  const terr = useTranslations("errors");
  const [labels, setLabels] = React.useState(initial);
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => setLabels(initial), [initial]);
  React.useEffect(() => {
    if (adding) inputRef.current?.focus();
  }, [adding]);

  if (labels.length === 0 && !canEdit) return null;

  const run = async (request: () => ReturnType<typeof addPageLabelAction>, onDone?: () => void) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await request();
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("unexpected"));
        return;
      }
      setLabels(result.data);
      onDone?.();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const label = normalizeLabel(draft);
    const problem = labelProblem(label);
    if (problem === "empty") return;
    if (problem) {
      toast.error(problem === "tooLong" ? t("labelTooLong", { max: MAX_LABEL_LENGTH }) : t("labelInvalid"));
      return;
    }
    void run(
      () => addPageLabelAction({ workspaceId, spaceKey, pageId, label }),
      () => {
        setDraft("");
        inputRef.current?.focus();
      },
    );
  };

  const remove = (label: string) => void run(() => removePageLabelAction({ workspaceId, spaceKey, pageId, label }));
  const atLimit = labels.length >= MAX_PAGE_LABELS;

  return (
    <section aria-labelledby="page-labels-heading" className="flex min-h-8 flex-wrap items-center gap-2 text-sm">
      <Tag aria-hidden="true" className="size-4 text-muted-foreground" />
      <h2 id="page-labels-heading" className="font-medium">
        {t("labels")}
      </h2>
      {labels.length === 0 ? <span className="text-muted-foreground">{t("noLabels")}</span> : null}
      <ul className="contents">
        {labels.map((label) => (
          <li key={label} className="inline-flex items-center">
            <Link
              href={`${base}/labels?label=${encodeURIComponent(label)}`}
              className={cn(lozengeVariants(), "h-6 px-2.5 text-xs hover:bg-accent", canEdit && "rounded-r-none pr-2")}
            >
              {label}
            </Link>
            {canEdit ? (
              <button
                type="button"
                aria-label={t("removeLabel", { label })}
                disabled={busy}
                onClick={() => remove(label)}
                className="inline-flex h-6 w-6 items-center justify-center rounded-r-full bg-secondary text-neutral-strong hover:bg-accent disabled:opacity-50"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {canEdit && !atLimit ? (
        adding ? (
          <form onSubmit={submit} className="flex items-center gap-1">
            <Input
              ref={inputRef}
              value={draft}
              maxLength={MAX_LABEL_LENGTH * 2}
              aria-label={t("newLabel")}
              placeholder={t("labelPlaceholder")}
              disabled={busy}
              className="h-7 w-40"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setDraft("");
                  setAdding(false);
                }
              }}
            />
            <Button type="submit" size="sm" variant="secondary" disabled={busy || !draft.trim()}>
              {t("add")}
            </Button>
          </form>
        ) : (
          <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(true)}>
            <Plus className="size-4" /> {t("addLabel")}
          </Button>
        )
      ) : null}
    </section>
  );
}
