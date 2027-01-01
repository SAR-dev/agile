"use client";

import { ChevronDown, Plus, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { createLabelAction, deleteLabelAction, renameLabelAction, updateProjectSettingsAction } from "@/app/actions/projects";
import { Section } from "@/components/system/section";
import { LabelChip, LabelColorPicker } from "@/components/tickets/label-color-picker";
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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DEFAULT_LABEL_COLOR, type LabelColor, resolveLabelColor } from "@/lib/projects/constants";
import { PROJECT_NAV_CHANGED } from "@/lib/projects/icons";
import { ArchiveProjectSection } from "./archive-project-section";

/** Plain view types for this screen — the settings form never needs the mock models. */
type PersonOption = { id: string; name: string; email: string; deactivated?: boolean };
type ProjectLabelView = { id: string; name: string; color?: string };
type ProjectView = {
  key: string;
  name: string;
  description: string;
  lead: { id: string };
  cycleEnabled: boolean;
  cycleWeeks: number;
  triageEnabled: boolean;
  triageRequirePriority: boolean;
  triageAssigneeIds: string[];
  labels: ProjectLabelView[];
};

type Props = {
  project: ProjectView;
  people: PersonOption[];
  canArchive: boolean;
  /** May change the project itself (workspace owner or project lead). */
  canManage: boolean;
  /** May manage the project's labels (members included, per the permission matrix). */
  canManageLabels: boolean;
  workspaceId: string;
};

/** Project settings: general fields, labels, sprint defaults and the owner-only danger zone. */
export function ProjectSettingsContent({ project, people, canArchive, canManage, canManageLabels, workspaceId }: Props) {
  const t = useTranslations("projectSettings");
  const nav = useTranslations("nav");
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [lead, setLead] = useState(project.lead.id);
  const [cycleEnabled, setCycleEnabled] = useState(project.cycleEnabled);
  const [cycleWeeks, setCycleWeeks] = useState(String(project.cycleWeeks));
  const [triageEnabled, setTriageEnabled] = useState(project.triageEnabled);
  const [triageRequirePriority, setTriageRequirePriority] = useState(project.triageRequirePriority);
  const [triageAssignees, setTriageAssignees] = useState<string[]>(project.triageAssigneeIds);
  const [labels, setLabels] = useState<ProjectLabelView[]>(project.labels);
  const [newLabel, setNewLabel] = useState("");
  const [labelDialogOpen, setLabelDialogOpen] = useState(false);
  const [newLabelColor, setNewLabelColor] = useState<LabelColor>(DEFAULT_LABEL_COLOR);
  const [pending, setPending] = useState(false);

  const [nameError, setNameError] = useState<string | null>(null);

  const save = async () => {
    if (pending) return;
    if (!name.trim()) {
      setNameError(t("nameRequired"));
      setTimeout(() => document.getElementById("project-name")?.focus(), 0);
      return;
    }
    setPending(true);
    try {
      const result = await updateProjectSettingsAction({
        workspaceId,
        key: project.key,
        name,
        description,
        leadId: lead || null,
        cycleEnabled,
        cycleWeeks: Number(cycleWeeks),
        triageEnabled,
        triageRequirePriority,
        triageAssigneeIds: triageAssignees,
      });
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
      toast.success(t("saved"));
      // The shell's project sidebar (Triage availability/count) reads settings separately.
      window.dispatchEvent(new Event(PROJECT_NAV_CHANGED));
    } finally {
      setPending(false);
    }
  };

  const addLabel = async () => {
    const value = newLabel.trim();
    if (!value || pending) return;
    setPending(true);
    try {
      const result = await createLabelAction({ workspaceId, projectKey: project.key, name: value, color: newLabelColor });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      savedLabelNamesRef.current.set(result.data.id, result.data.name);
      setLabels((prev) => [...prev, { id: result.data.id, name: result.data.name, color: result.data.color }]);
      setNewLabel("");
      setLabelDialogOpen(false);
      toast.success(t("labelAdded", { name: value }));
    } finally {
      setPending(false);
    }
  };
  // Last server-confirmed name per label; the rename input mutates local
  // state per keystroke, so failures restore from this snapshot.
  const savedLabelNamesRef = useRef(new Map(labels.map((label) => [label.id, label.name])));
  const [deletingLabel, setDeletingLabel] = useState<{ id: string; name: string } | null>(null);

  const renameLabel = async (id: string, value: string, color?: LabelColor) => {
    if (pending) return;
    const previousName = savedLabelNamesRef.current.get(id) ?? value;
    setPending(true);
    try {
      const result = await renameLabelAction({
        workspaceId,
        projectKey: project.key,
        labelId: id,
        name: value,
        ...(color ? { color } : {}),
      });
      if (!result.ok) {
        setLabels((prev) => prev.map((label) => (label.id === id ? { ...label, name: previousName } : label)));
        toast.error(result.error.message);
        return;
      }
      savedLabelNamesRef.current.set(id, value);
      setLabels((prev) => prev.map((label) => (label.id === id ? { ...label, name: value, ...(color ? { color } : {}) } : label)));
      toast.success(t("labelRenamed"));
    } finally {
      setPending(false);
    }
  };
  const deleteLabel = async (id: string) => {
    if (pending) return;
    setPending(true);
    try {
      const result = await deleteLabelAction({ workspaceId, projectKey: project.key, labelId: id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeletingLabel(null);
      setLabels((prev) => prev.filter((label) => label.id !== id));
      toast.success(t("labelDeleted"));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <Tabs defaultValue="general" className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger value="general">{nav("general")}</TabsTrigger>
          <TabsTrigger value="labels">{t("labels")}</TabsTrigger>
          <TabsTrigger value="danger">{t("dangerZone")}</TabsTrigger>
        </TabsList>
        <TabsContent value="general">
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
                <Input id="project-key" value={project.key} readOnly className="font-mono text-muted-foreground" />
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
            </Section>
            <Section
              className="max-w-2xl gap-3 rounded-lg border border-border bg-card p-4"
              titleClassName="text-base font-semibold"
              title={t("cycleAutomation")}
            >
              <div className="grid gap-1.5">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="project-cycle-enabled"
                    checked={cycleEnabled}
                    onCheckedChange={(checked) => setCycleEnabled(checked === true)}
                  />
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
                <Button type="button" onClick={() => void save()} disabled={!name.trim()}>
                  {t("saveChanges")}
                </Button>
              </div>
            </Section>
          </fieldset>
        </TabsContent>
        <TabsContent value="labels">
          <fieldset disabled={pending || !canManageLabels} className="m-0 min-w-0 border-0 p-0">
            <Section
              className="max-w-2xl gap-3 rounded-lg border border-border bg-card p-4"
              titleClassName="text-base font-semibold"
              title={t("labels")}
              description={t("labelsDescription")}
            >
              <div className="flex justify-end">
                <Dialog open={labelDialogOpen} onOpenChange={setLabelDialogOpen}>
                  <DialogTrigger asChild>
                    <Button type="button" variant="secondary" size="sm">
                      <Plus className="size-4" /> {t("add")}
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                      <DialogTitle>{t("newLabelAria")}</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-3">
                      <Input
                        aria-label={t("newLabelAria")}
                        placeholder={t("newLabelPlaceholder")}
                        value={newLabel}
                        autoFocus
                        onChange={(event) => setNewLabel(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && !event.nativeEvent.isComposing && newLabel.trim()) void addLabel();
                        }}
                      />
                      <LabelColorPicker value={newLabelColor} onChange={setNewLabelColor} id="new-label-color" />
                    </div>
                    <DialogFooter>
                      <Button type="button" onClick={() => void addLabel()} disabled={!newLabel.trim() || pending}>
                        {t("add")}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>
              <ul className="divide-y divide-border rounded-lg border border-border">
                {labels.map((label) => (
                  <li key={label.id} className="flex items-center gap-2 p-2">
                    <Input
                      aria-label={t("renameLabelAria", { name: label.name })}
                      value={label.name}
                      onChange={(event) =>
                        setLabels((prev) => prev.map((item) => (item.id === label.id ? { ...item, name: event.target.value } : item)))
                      }
                      className="max-w-xs"
                    />
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button type="button" variant="ghost" size="sm" aria-label={t("renameLabelAria", { name: label.name })}>
                          <LabelChip label={label.name} color={resolveLabelColor(label.color)} />
                          <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="end">
                        <LabelColorPicker
                          value={resolveLabelColor(label.color)}
                          onChange={(color) => void renameLabel(label.id, label.name, color)}
                          id={`label-color-${label.id}`}
                        />
                      </PopoverContent>
                    </Popover>
                    <Button type="button" variant="secondary" size="sm" onClick={() => renameLabel(label.id, label.name)}>
                      {t("rename")}
                    </Button>
                    <div className="flex-1" />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("deleteLabelAria", { name: label.name })}
                      onClick={() => setDeletingLabel(label)}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </li>
                ))}
              </ul>
            </Section>
          </fieldset>
        </TabsContent>
        <TabsContent value="danger">
          <fieldset disabled={pending} className="m-0 min-w-0 border-0 p-0">
            <ArchiveProjectSection workspaceId={workspaceId} projectKey={project.key} projectName={project.name} canArchive={canArchive} />
          </fieldset>
        </TabsContent>
      </Tabs>

      <AlertDialog
        open={deletingLabel !== null}
        onOpenChange={(open) => {
          if (!open && pending) return;
          if (!open) setDeletingLabel(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteLabelTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteLabelBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={pending}
              aria-busy={pending || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (deletingLabel) void deleteLabel(deletingLabel.id);
              }}
            >
              {t("deleteLabel")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
