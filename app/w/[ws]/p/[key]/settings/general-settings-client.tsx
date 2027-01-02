"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { updateProjectSettingsAction } from "@/app/actions/projects";
import { Section } from "@/components/system/section";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PROJECT_NAV_CHANGED } from "@/lib/projects/icons";
import { useUnsavedGuard } from "./use-unsaved-guard";

type PersonOption = { id: string; name: string };

type Props = {
  workspaceId: string;
  projectKey: string;
  /** Immutable key shown read-only; the editable fields are the initial values. */
  initial: { name: string; description: string; leadId: string };
  people: PersonOption[];
  canManage: boolean;
};

/** General tab form: name, key (read-only), description and lead, with its own Save. */
export function GeneralSettingsClient({ workspaceId, projectKey, initial, people, canManage }: Props) {
  const t = useTranslations("projectSettings");
  const nav = useTranslations("nav");
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [lead, setLead] = useState(initial.leadId);
  const [saved, setSaved] = useState(initial);
  const [pending, setPending] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const dirty = name !== saved.name || description !== saved.description || lead !== saved.leadId;
  useUnsavedGuard(dirty);

  const save = async () => {
    if (pending) return;
    if (!name.trim()) {
      setNameError(t("nameRequired"));
      setTimeout(() => document.getElementById("project-name")?.focus(), 0);
      return;
    }
    setPending(true);
    try {
      const result = await updateProjectSettingsAction({ workspaceId, key: projectKey, name, description, leadId: lead || null });
      if (!result.ok) {
        const fieldError = result.error.fields?.name;
        if (fieldError) {
          setNameError(fieldError);
          setTimeout(() => document.getElementById("project-name")?.focus(), 0);
        } else {
          toast.error(result.error.message);
        }
        return;
      }
      setNameError(null);
      setSaved({ name, description, leadId: lead });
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
        title={nav("general")}
        description={t("generalDescription")}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="project-name">{t("name")}</Label>
          <Input
            id="project-name"
            maxLength={15}
            value={name}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? "project-name-error" : undefined}
            onChange={(event) => {
              setName(event.target.value);
              setNameError(null);
            }}
          />
          <p id="project-name-error" role={nameError ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
            {nameError ?? ""}
          </p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="project-key">{t("key")}</Label>
          <Input id="project-key" value={projectKey} readOnly className="font-mono text-muted-foreground" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="project-description">{t("description")}</Label>
          <Textarea id="project-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="project-lead">{t("lead")}</Label>
          <Select value={lead} onValueChange={setLead}>
            <SelectTrigger id="project-lead" aria-label={t("projectLead")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {people.map((person) => (
                <SelectItem key={person.id} value={person.id}>
                  {person.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex justify-end">
          <Button type="button" onClick={() => void save()} disabled={!name.trim() || pending}>
            {t("saveChanges")}
          </Button>
        </div>
      </Section>
    </fieldset>
  );
}
