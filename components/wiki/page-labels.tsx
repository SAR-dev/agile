"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addPageLabelAction, removePageLabelAction } from "@/app/actions/wiki-pages";
import { LabelsPicker } from "@/components/tickets/pickers/labels-picker";
import { lozengeVariants } from "@/components/ui/lozenge-variants";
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
  /** Labels already used in the space. */
  suggestions?: string[];
  /** Called with the saved list after every add or remove, so the section header can keep its count and preview current. */
  onLabelsChange?: (labels: string[]) => void;
};

/** Labels of one page: chips that open the space's label view, plus add and remove for editors. */
export function PageLabels({
  workspaceId,
  spaceKey,
  pageId,
  base,
  labels: initial,
  canEdit,
  onLabelsChange,
  suggestions = [],
}: PageLabelsProps) {
  const t = useTranslations("wikiPage");
  const terr = useTranslations("errors");
  const [labels, setLabels] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setLabels(initial), [initial]);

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
      onLabelsChange?.(result.data);
      onDone?.();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusy(false);
    }
  };

  const add = async (raw: string): Promise<boolean> => {
    const label = normalizeLabel(raw);
    const problem = labelProblem(label);
    if (problem) {
      if (problem !== "empty") toast.error(problem === "tooLong" ? t("labelTooLong", { max: MAX_LABEL_LENGTH }) : t("labelInvalid"));
      return false;
    }
    let saved = false;
    await run(
      () => addPageLabelAction({ workspaceId, spaceKey, pageId, label }),
      () => {
        saved = true;
      },
    );
    return saved;
  };
  const remove = (label: string) => void run(() => removePageLabelAction({ workspaceId, spaceKey, pageId, label }));
  const atLimit = labels.length >= MAX_PAGE_LABELS;

  const chips = (
    <>
      {labels.length > 0 ? (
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
                  className="inline-flex h-6 w-7 items-center justify-center rounded-r-full bg-secondary text-neutral-strong hover:bg-accent disabled:opacity-50"
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canEdit && !atLimit ? (
        <LabelsPicker
          plain
          value={labels}
          labels={[...new Set([...suggestions, ...labels])].map((name) => ({ id: name, name }))}
          onValueChange={(next) => {
            const added = next.find((label) => !labels.includes(label));
            const removed = labels.find((label) => !next.includes(label));
            if (added) void add(added);
            else if (removed) remove(removed);
          }}
          onCreate={add}
        />
      ) : null}
      {canEdit && atLimit ? <p className="text-xs text-muted-foreground">{t("labelLimit", { max: MAX_PAGE_LABELS })}</p> : null}
    </>
  );

  return <div className="flex flex-wrap items-center gap-1.5">{chips}</div>;
}
