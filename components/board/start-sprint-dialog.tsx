"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Emitted form values: blank dates become null so the server's ISO-date schema accepts them. */
export type SprintFormData = { name: string; startDate: string | null; endDate: string | null; goal: string };
/** Result the parent reports back: `ok:false` keeps the dialog open (typed values preserved); `fields` maps server field errors to inputs. */
export type SprintSubmitResult = { ok: boolean; fields?: Record<string, string> };
/** Input state: native date inputs need strings, not null. */
type SprintFormState = { name: string; startDate: string; endDate: string; goal: string };

type StartSprintDialogProps = {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** `null` renders no trigger, for a parent that opens the dialog itself. */
  trigger?: ReactNode;
  defaultName?: string;
  defaultStartDate?: string;
  defaultEndDate?: string;
  defaultGoal?: string;
  /** The same form serves create, start and edit; only the wording changes. */
  title?: string;
  submitLabel?: string;
  onStart?: (data: SprintFormData) => unknown;
};

/** Wave 0 extension (A8): empty defaults — callers pass real defaults for edit flows. */
const BASE_FORM: SprintFormState = { name: "", startDate: "", endDate: "", goal: "" };

/** Sprint setup form: name, date range and goal. Works controlled or via its own trigger. */
function StartSprintDialog({
  open,
  onOpenChange,
  trigger,
  defaultName,
  defaultStartDate,
  defaultEndDate,
  defaultGoal,
  title,
  submitLabel,
  onStart,
}: StartSprintDialogProps) {
  const t = useTranslations("board");
  const [internalOpen, setInternalOpen] = useState(false);
  const [form, setForm] = useState<SprintFormState>(BASE_FORM);
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const isOpen = open ?? internalOpen;

  const defaults = (): SprintFormState => ({
    name: defaultName ?? BASE_FORM.name,
    startDate: defaultStartDate ?? BASE_FORM.startDate,
    endDate: defaultEndDate ?? BASE_FORM.endDate,
    goal: defaultGoal ?? "",
  });

  const handleOpenChange = (next: boolean) => {
    if (!next && pending) return;
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };

  // Reset on every open, whether the trigger or the parent opened it.
  const [wasOpen, setWasOpen] = useState(false);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setForm(defaults());
      setFieldErrors({});
    }
  }

  const setField = (field: keyof SprintFormState, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: "" }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const name = form.name.trim();
    if (!name) return;
    setPending(true);
    try {
      const result = (await onStart?.({
        name,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
        goal: form.goal.trim(),
      })) as SprintSubmitResult | undefined;
      if (result && typeof result === "object" && result.ok === false) {
        // Stay open with the typed values intact; show field errors inline.
        setFieldErrors(result.fields ?? {});
        const firstId = result.fields?.name
          ? "sprint-name"
          : result.fields?.startDate
            ? "sprint-start"
            : result.fields?.endDate
              ? "sprint-end"
              : result.fields?.goal
                ? "sprint-goal"
                : null;
        if (firstId) setTimeout(() => document.getElementById(firstId)?.focus(), 0);
        return;
      }
      handleOpenChange(false);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      {trigger === null ? null : (
        <DialogTrigger asChild>{trigger ?? <Button variant="secondary">{t("startSprint")}</Button>}</DialogTrigger>
      )}
      <DialogContent>
        <div data-slot="start-sprint-dialog" className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{title ?? t("startSprint")}</DialogTitle>
            <DialogDescription>{t("sprintDialogDescription")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit}>
            <fieldset disabled={pending} className="m-0 grid min-w-0 gap-3 border-0 p-0">
              <div className="grid gap-1.5">
                <Label htmlFor="sprint-name">{t("name")}</Label>
                <Input
                  id="sprint-name"
                  autoFocus
                  value={form.name}
                  aria-invalid={fieldErrors.name ? true : undefined}
                  aria-describedby={fieldErrors.name ? "sprint-name-error" : undefined}
                  onChange={(event) => setField("name", event.target.value)}
                />
                <p id="sprint-name-error" role={fieldErrors.name ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                  {fieldErrors.name ?? ""}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="sprint-start">{t("startDate")}</Label>
                  <Input
                    id="sprint-start"
                    type="date"
                    value={form.startDate}
                    aria-invalid={fieldErrors.startDate ? true : undefined}
                    aria-describedby={fieldErrors.startDate ? "sprint-start-error" : undefined}
                    onChange={(event) => setField("startDate", event.target.value)}
                  />
                  <p
                    id="sprint-start-error"
                    role={fieldErrors.startDate ? "alert" : undefined}
                    className="min-h-4 text-xs text-destructive"
                  >
                    {fieldErrors.startDate ?? ""}
                  </p>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="sprint-end">{t("endDate")}</Label>
                  <Input
                    id="sprint-end"
                    type="date"
                    value={form.endDate}
                    aria-invalid={fieldErrors.endDate ? true : undefined}
                    aria-describedby={fieldErrors.endDate ? "sprint-end-error" : undefined}
                    onChange={(event) => setField("endDate", event.target.value)}
                  />
                  <p id="sprint-end-error" role={fieldErrors.endDate ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                    {fieldErrors.endDate ?? ""}
                  </p>
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="sprint-goal">{t("goal")}</Label>
                <Textarea
                  id="sprint-goal"
                  rows={2}
                  value={form.goal}
                  aria-invalid={fieldErrors.goal ? true : undefined}
                  aria-describedby={fieldErrors.goal ? "sprint-goal-error" : undefined}
                  onChange={(event) => setField("goal", event.target.value)}
                  placeholder={t("goalPlaceholder")}
                />
                <p id="sprint-goal-error" role={fieldErrors.goal ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                  {fieldErrors.goal ?? ""}
                </p>
              </div>
              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => handleOpenChange(false)}>
                  {t("cancel")}
                </Button>
                <Button type="submit" disabled={!form.name.trim()} aria-busy={pending || undefined}>
                  {submitLabel ?? title ?? t("startSprint")}
                </Button>
              </DialogFooter>
            </fieldset>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type { StartSprintDialogProps };
export { StartSprintDialog };
