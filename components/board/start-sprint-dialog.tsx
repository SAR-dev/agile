"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Emitted form values: blank dates become null so the server's ISO-date schema accepts them. */
export type SprintFormData = { name: string; startDate: string | null; endDate: string | null; goal: string };
/** Input state: native date inputs need strings, not null. */
type SprintFormState = { name: string; startDate: string; endDate: string; goal: string };

type StartSprintDialogProps = {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  defaultName?: string;
  defaultStartDate?: string;
  defaultEndDate?: string;
  defaultGoal?: string;
  /** The same form serves create, start and edit; only the wording changes. */
  title?: string;
  submitLabel?: string;
  onStart?: (data: SprintFormData) => void;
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
  const isOpen = open ?? internalOpen;

  const defaults = (): SprintFormState => ({
    name: defaultName ?? BASE_FORM.name,
    startDate: defaultStartDate ?? BASE_FORM.startDate,
    endDate: defaultEndDate ?? BASE_FORM.endDate,
    goal: defaultGoal ?? "",
  });

  const handleOpenChange = (next: boolean) => {
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
    if (next) setForm(defaults());
  };

  const setField = (field: keyof SprintFormState, value: string) => setForm((prev) => ({ ...prev, [field]: value }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = form.name.trim();
    if (!name) return;
    onStart?.({
      name,
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      goal: form.goal.trim(),
    });
    handleOpenChange(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger ?? <Button variant="secondary">{t("startSprint")}</Button>}</DialogTrigger>
      <DialogContent>
        <div data-slot="start-sprint-dialog" className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{title ?? t("startSprint")}</DialogTitle>
            <DialogDescription>{t("sprintDialogDescription")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="sprint-name">{t("name")}</Label>
              <Input id="sprint-name" value={form.name} onChange={(event) => setField("name", event.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="sprint-start">{t("startDate")}</Label>
                <Input
                  id="sprint-start"
                  type="date"
                  value={form.startDate}
                  onChange={(event) => setField("startDate", event.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="sprint-end">{t("endDate")}</Label>
                <Input id="sprint-end" type="date" value={form.endDate} onChange={(event) => setField("endDate", event.target.value)} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sprint-goal">{t("goal")}</Label>
              <Textarea
                id="sprint-goal"
                rows={2}
                value={form.goal}
                onChange={(event) => setField("goal", event.target.value)}
                placeholder={t("goalPlaceholder")}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => handleOpenChange(false)}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={!form.name.trim()}>
                {submitLabel ?? title ?? t("startSprint")}
              </Button>
            </DialogFooter>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type { StartSprintDialogProps };
export { StartSprintDialog };
