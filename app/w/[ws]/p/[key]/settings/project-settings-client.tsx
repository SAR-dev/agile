"use client";

import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import { toast } from "sonner";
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
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Person, Project, ProjectLabel } from "@/lib/mock/types";

type Props = { project: Project; people: Person[]; canArchive: boolean };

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
export function ProjectSettingsContent({ project, people, canArchive }: Props) {
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [lead, setLead] = useState(project.lead.id);
  const [labels, setLabels] = useState<ProjectLabel[]>(project.labels);
  const [newLabel, setNewLabel] = useState("");
  const [defaultLength, setDefaultLength] = useState("2 weeks");

  const addLabel = () => {
    const value = newLabel.trim();
    if (!value) return;
    setLabels((prev) => [...prev, { id: value.toLowerCase().replace(/\s+/g, "-"), name: value, tone: "neutral" }]);
    setNewLabel("");
    toast.success(`Label "${value}" added`);
  };
  const renameLabel = (id: string, value: string) => {
    setLabels((prev) => prev.map((label) => (label.id === id ? { ...label, name: value } : label)));
    toast.success("Label renamed");
  };
  const deleteLabel = (id: string) => {
    setLabels((prev) => prev.filter((label) => label.id !== id));
    toast.success("Label deleted");
  };

  return (
    <Tabs defaultValue="general" className="flex flex-col gap-4">
      <TabsList>
        <TabsTrigger value="general">General</TabsTrigger>
        <TabsTrigger value="labels">Labels</TabsTrigger>
        <TabsTrigger value="sprints">Sprint defaults</TabsTrigger>
        <TabsTrigger value="danger">Danger zone</TabsTrigger>
      </TabsList>
      <TabsContent value="general">
        <Section title="General" description="The key is fixed once the project is created.">
          <div className="grid gap-1.5">
            <Label htmlFor="project-name">Name</Label>
            <Input id="project-name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="project-key">Key</Label>
            <Input id="project-key" value={project.key} readOnly className="font-mono text-muted-foreground" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="project-description">Description</Label>
            <Textarea id="project-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="project-lead">Lead</Label>
            <Select value={lead} onValueChange={setLead}>
              <SelectTrigger id="project-lead" aria-label="Project lead">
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
            <Button type="button" onClick={() => toast.success("Project settings saved")}>
              Save changes
            </Button>
          </div>
        </Section>
      </TabsContent>
      <TabsContent value="labels">
        <Section title="Labels" description="Owners and members can add and rename labels in the prototype.">
          <div className="flex gap-2">
            <Input
              aria-label="New label name"
              placeholder="New label"
              value={newLabel}
              onChange={(event) => setNewLabel(event.target.value)}
            />
            <Button type="button" onClick={addLabel} disabled={!newLabel.trim()}>
              <Plus className="size-4" /> Add
            </Button>
          </div>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {labels.map((label) => (
              <li key={label.id} className="flex items-center gap-2 p-2">
                <Input
                  aria-label={`Rename ${label.name}`}
                  value={label.name}
                  onChange={(event) =>
                    setLabels((prev) => prev.map((item) => (item.id === label.id ? { ...item, name: event.target.value } : item)))
                  }
                  className="max-w-xs"
                />
                <Button type="button" variant="secondary" size="sm" onClick={() => renameLabel(label.id, label.name)}>
                  Rename
                </Button>
                <div className="flex-1" />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete ${label.name}`}
                  onClick={() => deleteLabel(label.id)}
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      </TabsContent>
      <TabsContent value="sprints">
        <Section title="Sprint defaults" description="Used when a sprint is created from the backlog.">
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor="sprint-length">Default sprint length</Label>
            <Select value={defaultLength} onValueChange={setDefaultLength}>
              <SelectTrigger id="sprint-length" aria-label="Default sprint length">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["1 week", "2 weeks", "3 weeks", "4 weeks"].map((length) => (
                  <SelectItem key={length} value={length}>
                    {length}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex justify-end">
            <Button type="button" onClick={() => toast.success(`Default sprint length set to ${defaultLength}`)}>
              Save defaults
            </Button>
          </div>
        </Section>
      </TabsContent>
      <TabsContent value="danger">
        <section className="flex max-w-2xl flex-col gap-2 rounded-lg border border-destructive/40 bg-card p-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <AlertTriangle className="size-4 text-destructive" /> Danger zone
          </h2>
          <p className="text-xs text-muted-foreground">Archiving makes this project read-only until it is restored.</p>
          {canArchive ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="destructive" className="w-fit">
                  Archive project
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Archive {project.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Issues stay in place but nobody can edit them until the project is restored.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={() => toast.success("Project archived (prototype)")}
                  >
                    Archive
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : (
            <p className="text-xs text-muted-foreground">Only workspace owners can archive this project.</p>
          )}
        </section>
      </TabsContent>
    </Tabs>
  );
}
