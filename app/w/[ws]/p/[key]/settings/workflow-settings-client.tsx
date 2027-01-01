"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { updateProjectSettingsAction } from "@/app/actions/projects";
import { Section } from "@/components/system/section";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PROJECT_NAV_CHANGED } from "@/lib/projects/icons";
import { useUnsavedGuard } from "./use-unsaved-guard";

type PersonOption = { id: string; name: string; deactivated?: boolean };

type CycleTriageInitial = {
  cycleEnabled: boolean;
  cycleWeeks: number;
  triageEnabled: boolean;
  triageRequirePriority: boolean;
  triageAssigneeIds: string[];
};

type Props = {
  workspaceId: string;
  projectKey: string;
  initial: CycleTriageInitial;
  people: PersonOption[];
  canManage: boolean;
};

/** Workflow tab form: cycle automation and the triage queue, with its own Save. */
export function WorkflowSettingsClient({ workspaceId, projectKey, initial, people, canManage }: Props) {
  const t = useTranslations("projectSettings");
  const [cycleEnabled, setCycleEnabled] = useState(initial.cycleEnabled);
  const [cycleWeeks, setCycleWeeks] = useState(String(initial.cycleWeeks));
  const [triageEnabled, setTriageEnabled] = useState(initial.triageEnabled);
  const [triageRequirePriority, setTriageRequirePriority] = useState(initial.triageRequirePriority);
  const [triageAssignees, setTriageAssignees] = useState<string[]>(initial.triageAssigneeIds);
  const [saved, setSaved] = useState<CycleTriageInitial>(initial);
  const [pending, setPending] = useState(false);

  const dirty =
    cycleEnabled !== saved.cycleEnabled ||
    cycleWeeks !== String(saved.cycleWeeks) ||
    triageEnabled !== saved.triageEnabled ||
    triageRequirePriority !== saved.triageRequirePriority ||
    triageAssignees.join(",") !== saved.triageAssigneeIds.join(",");
  useUnsavedGuard(dirty);

  const save = async () => {
    if (pending) return;
    setPending(true);
    try {
      const result = await updateProjectSettingsAction({
        workspaceId,
        key: projectKey,
        cycleEnabled,
        cycleWeeks: Number(cycleWeeks),
        triageEnabled,
        triageRequirePriority,
        triageAssigneeIds: triageAssignees,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setSaved({
        cycleEnabled,
        cycleWeeks: Number(cycleWeeks),
        triageEnabled,
        triageRequirePriority,
        triageAssigneeIds: triageAssignees,
      });
      toast.success(t("saved"));
      window.dispatchEvent(new Event(PROJECT_NAV_CHANGED));
    } finally {
      setPending(false);
    }
  };

  return (
    <fieldset disabled={pending || !canManage} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
      <Section
        className="max-w-2xl gap-3 rounded-lg border border-border bg-card p-4"
        titleClassName="text-base font-semibold"
        title={t("cycleAutomation")}
      >
        <div className="grid gap-1.5">
          <div className="flex items-center gap-2">
            <Checkbox id="project-cycle-enabled" checked={cycleEnabled} onCheckedChange={(checked) => setCycleEnabled(checked === true)} />
            <Label htmlFor="project-cycle-enabled">{t("cycleAutomation")}</Label>
          </div>
          <p className="text-xs text-muted-foreground">{t("cycleAutomationHint")}</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="project-cycle-weeks">{t("cycleWeeks")}</Label>
          <Select value={cycleWeeks} onValueChange={setCycleWeeks} disabled={!cycleEnabled}>
            <SelectTrigger id="project-cycle-weeks" aria-label={t("cycleWeeks")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[1, 2, 3, 4].map((weeks) => (
                <SelectItem key={weeks} value={String(weeks)}>
                  {t("cycleWeeksOption", { count: weeks })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Section>
      <Section
        className="max-w-2xl gap-3 rounded-lg border border-border bg-card p-4"
        titleClassName="text-base font-semibold"
        title={t("triageQueue")}
      >
        <div className="grid gap-1.5">
          <div className="flex items-center gap-2">
            <Checkbox
              id="project-triage-enabled"
              checked={triageEnabled}
              onCheckedChange={(checked) => setTriageEnabled(checked === true)}
            />
            <Label htmlFor="project-triage-enabled">{t("triageQueue")}</Label>
          </div>
          <p className="text-xs text-muted-foreground">{t("triageQueueHint")}</p>
          <div className="flex items-center gap-2">
            <Checkbox
              id="project-triage-require-priority"
              checked={triageRequirePriority}
              disabled={!triageEnabled}
              onCheckedChange={(checked) => setTriageRequirePriority(checked === true)}
            />
            <Label htmlFor="project-triage-require-priority">{t("triageRequirePriority")}</Label>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="project-triage-assignees">{t("triageAssignees")}</Label>
            <div className="flex flex-wrap items-center gap-1.5">
              {triageAssignees.map((personId) => {
                const person = people.find((entry) => entry.id === personId);
                return (
                  <span
                    key={personId}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs"
                  >
                    {person?.name ?? personId}
                    <button
                      type="button"
                      aria-label={t("removeTriageAssignee", { name: person?.name ?? personId })}
                      onClick={() => setTriageAssignees((prev) => prev.filter((id) => id !== personId))}
                      className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </span>
                );
              })}
              <Select
                value=""
                onValueChange={(value) => value && setTriageAssignees((prev) => (prev.includes(value) ? prev : [...prev, value]))}
                disabled={!triageEnabled}
              >
                <SelectTrigger id="project-triage-assignees" aria-label={t("triageAssignees")} className="w-48">
                  <SelectValue placeholder={t("addTriageAssignee")} />
                </SelectTrigger>
                <SelectContent>
                  {people
                    .filter((person) => !person.deactivated && !triageAssignees.includes(person.id))
                    .map((person) => (
                      <SelectItem key={person.id} value={person.id}>
                        {person.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <p className="text-xs text-muted-foreground">{t("triageAssigneesHint")}</p>
          </div>
        </div>
        <div className="flex justify-end">
          <Button type="button" onClick={() => void save()} disabled={pending}>
            {t("saveChanges")}
          </Button>
        </div>
      </Section>
    </fieldset>
  );
}
