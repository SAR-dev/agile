"use client";

import { AlertTriangle, ChevronDown, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { useState } from "react";
import { toast } from "sonner";
import {
  archiveProjectAction,
  createLabelAction,
  deleteLabelAction,
  renameLabelAction,
  updateProjectSettingsAction,
} from "@/app/actions/projects";
import { LabelChip, LabelColorPicker } from "@/components/issues/label-color-picker";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DEFAULT_LABEL_COLOR, type LabelColor, resolveLabelColor } from "@/lib/projects/constants";

/** Plain view types for this screen — the settings form never needs the mock models. */
type PersonOption = { id: string; name: string; email: string };
type ProjectLabelView = { id: string; name: string; color?: string };
type ProjectView = {
  key: string;
  name: string;
  description: string;
  lead: { id: string };
  cycleEnabled: boolean;
  cycleWeeks: number;
  labels: ProjectLabelView[];
};

type Props = { project: ProjectView; people: PersonOption[]; canArchive: boolean; workspaceId: string };

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="flex max-w-2xl flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

/** Project settings: general fields, labels, sprint defaults and the owner-only danger zone. */
export function ProjectSettingsContent({ project, people, canArchive, workspaceId }: Props) {
  const t = useTranslations("projectSettings");
  const nav = useTranslations("nav");
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [lead, setLead] = useState(project.lead.id);
  const [cycleEnabled, setCycleEnabled] = useState(project.cycleEnabled);
  const [cycleWeeks, setCycleWeeks] = useState(String(project.cycleWeeks));
  const [labels, setLabels] = useState<ProjectLabelView[]>(project.labels);
  const [newLabel, setNewLabel] = useState("");
  const [newLabelColor, setNewLabelColor] = useState<LabelColor>(DEFAULT_LABEL_COLOR);

  const save = async () => {
    const result = await updateProjectSettingsAction({
      workspaceId,
      key: project.key,
      name,
      description,
      leadId: lead || null,
      cycleEnabled,
      cycleWeeks: Number(cycleWeeks),
    });
    if (!result.ok) toast.error(result.error.message);
    else toast.success(t("saved"));
  };

  const addLabel = async () => {
    const value = newLabel.trim();
    if (!value) return;
    const result = await createLabelAction({ workspaceId, projectKey: project.key, name: value, color: newLabelColor });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setLabels((prev) => [...prev, { id: result.data.id, name: result.data.name, color: result.data.color }]);
    setNewLabel("");
    toast.success(t("labelAdded", { name: value }));
  };
  const renameLabel = async (id: string, value: string, color?: LabelColor) => {
    const result = await renameLabelAction({ workspaceId, projectKey: project.key, labelId: id, name: value, ...(color ? { color } : {}) });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setLabels((prev) => prev.map((label) => (label.id === id ? { ...label, name: value, ...(color ? { color } : {}) } : label)));
    toast.success(t("labelRenamed"));
  };
  const deleteLabel = async (id: string) => {
    const result = await deleteLabelAction({ workspaceId, projectKey: project.key, labelId: id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setLabels((prev) => prev.filter((label) => label.id !== id));
    toast.success(t("labelDeleted"));
  };

  const archive = async () => {
    const result = await archiveProjectAction({ workspaceId, key: project.key });
    if (!result.ok) toast.error(result.error.message);
    else toast.success(t("projectArchived"));
  };

  return (
    <Tabs defaultValue="general" className="flex flex-col gap-4">
      <TabsList>
        <TabsTrigger value="general">{nav("general")}</TabsTrigger>
        <TabsTrigger value="labels">{t("labels")}</TabsTrigger>
        <TabsTrigger value="danger">{t("dangerZone")}</TabsTrigger>
      </TabsList>
      <TabsContent value="general">
        <Section title={nav("general")} description={t("generalDescription")}>
          <div className="grid gap-1.5">
            <Label htmlFor="project-name">{t("name")}</Label>
            <Input id="project-name" value={name} onChange={(event) => setName(event.target.value)} />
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
          <div className="flex justify-end">
            <Button type="button" onClick={save}>
              {t("saveChanges")}
            </Button>
          </div>
        </Section>
      </TabsContent>
      <TabsContent value="labels">
        <Section title={t("labels")} description={t("labelsDescription")}>
          <div className="flex flex-wrap items-end gap-2">
            <div className="grid min-w-52 flex-1 gap-1.5">
              <Input
                aria-label={t("newLabelAria")}
                placeholder={t("newLabelPlaceholder")}
                value={newLabel}
                onChange={(event) => setNewLabel(event.target.value)}
              />
            </div>
            <LabelColorPicker value={newLabelColor} onChange={setNewLabelColor} id="new-label-color" />
            <Button type="button" onClick={addLabel} disabled={!newLabel.trim()}>
              <Plus className="size-4" /> {t("add")}
            </Button>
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
                  onClick={() => deleteLabel(label.id)}
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      </TabsContent>
      <TabsContent value="danger">
        <section className="flex max-w-2xl flex-col gap-2 rounded-lg border border-destructive/40 bg-card p-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <AlertTriangle className="size-4 text-destructive" /> {t("dangerZone")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("archiveDescription")}</p>
          {canArchive ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="destructive" className="w-fit">
                  {t("archiveProject")}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("archiveTitle", { name: project.name })}</AlertDialogTitle>
                  <AlertDialogDescription>{t("archiveBody")}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
                  <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={archive}>
                    {t("archive")}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : (
            <p className="text-xs text-muted-foreground">{t("onlyOwnersArchive")}</p>
          )}
        </section>
      </TabsContent>
    </Tabs>
  );
}
