"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addAgendaTopicsAction } from "@/app/actions/meetings";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { AgendaSuggestionsView } from "@/lib/meetings/types";

const GROUPS = [
  { key: "blocked", label: "suggestionsBlocked" },
  { key: "overdue", label: "suggestionsOverdue" },
  { key: "done", label: "suggestionsDone" },
] as const;

/** Project tickets worth discussing. Nothing is inserted until the user picks and confirms. */
export function AgendaSuggestions({
  workspaceId,
  meetingId,
  suggestions,
}: {
  workspaceId: string;
  meetingId: string;
  suggestions: AgendaSuggestionsView;
}) {
  const t = useTranslations("meetings");
  const router = useRouter();
  const idPrefix = React.useId();
  const [selected, setSelected] = React.useState<ReadonlySet<number>>(new Set());
  const [confirming, setConfirming] = React.useState(false);
  const [adding, setAdding] = React.useState(false);

  const all = GROUPS.flatMap((group) => suggestions[group.key]);
  if (all.length === 0) return null;
  // A refresh can drop tickets that were ticked; only what is still listed is sent.
  const picked = all.filter((topic) => selected.has(topic.number)).map((topic) => topic.number);

  const toggle = (number: number, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(number);
      else next.delete(number);
      return next;
    });

  const add = async () => {
    if (adding || picked.length === 0) return;
    setAdding(true);
    try {
      const result = await addAgendaTopicsAction({
        workspaceId,
        meetingId,
        ticketNumbers: picked,
        confirmedAudience: suggestions.widerAudience,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setSelected(new Set());
      if (result.data.conflict) toast.warning(t("suggestionsConflict"));
      else toast.success(t("suggestionsAdded", { count: result.data.added }));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setAdding(false);
    }
  };

  return (
    <details className="rounded-lg border border-border bg-card p-3 text-sm" data-slot="agenda-suggestions">
      <summary className="cursor-pointer font-medium">{t("suggestionsTitle", { count: all.length })}</summary>
      <div className="mt-3 flex flex-col gap-3">
        {GROUPS.map((group) =>
          suggestions[group.key].length > 0 ? (
            <fieldset key={group.key} className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t(group.label)}</legend>
              {suggestions[group.key].map((topic) => (
                <div key={topic.number} className="flex items-start gap-2">
                  <Checkbox
                    id={`${idPrefix}-${topic.number}`}
                    className="mt-0.5"
                    checked={selected.has(topic.number)}
                    onCheckedChange={(on) => toggle(topic.number, on === true)}
                  />
                  <label htmlFor={`${idPrefix}-${topic.number}`} className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="font-mono text-xs text-muted-foreground">{topic.key}</span> {topic.title}
                  </label>
                </div>
              ))}
            </fieldset>
          ) : null,
        )}
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={adding || picked.length === 0}
            aria-busy={adding || undefined}
            onClick={() => (suggestions.widerAudience ? setConfirming(true) : void add())}
          >
            {t("suggestionsAdd")}
          </Button>
        </div>
      </div>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("suggestionsWarnTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("suggestionsWarnBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void add()}>{t("suggestionsWarnConfirm")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </details>
  );
}
