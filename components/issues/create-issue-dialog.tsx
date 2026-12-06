"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { createIssueAction } from "@/app/actions/issues";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import type { IssueType, Priority } from "@/components/ui/issue-meta";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import {
  AssigneePicker,
  EstimatePicker,
  type IssuePerson,
  type LabelOption,
  LabelsPicker,
  type ParentOption,
  ParentPicker,
  type SprintOption,
  SprintPicker,
} from "./pickers";

export type NewIssueDraft = {
  projectKey: string;
  type: IssueType;
  priority: Priority;
  title: string;
  description: string;
  assigneeId?: string | null;
  sprintId?: string | null;
  parentId?: string | null;
  labelIds?: string[];
  estimate?: number | null;
};

type CreateIssueDialogProps = {
  trigger?: React.ReactNode;
  children?: React.ReactNode;
  onCreate?: (draft: NewIssueDraft) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  workspaceId?: string;
  projectKey?: string;
  projects?: { key: string; name: string }[];
  people?: IssuePerson[];
  sprints?: SprintOption[];
  labels?: LabelOption[];
  parents?: ParentOption[];
  className?: string;
};

function CreateIssueDialog({
  trigger,
  children,
  onCreate,
  open,
  onOpenChange,
  workspaceId,
  projectKey,
  projects,
  people = [],
  sprints = [],
  labels = [],
  parents = [],
  className,
}: CreateIssueDialogProps) {
  const router = useRouter();
  const id = React.useId();
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [key, setKey] = React.useState(projectKey ?? "");
  const [type, setType] = React.useState<IssueType>("task");
  const [priority, setPriority] = React.useState<Priority>("medium");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [assigneeId, setAssigneeId] = React.useState("");
  const [sprintId, setSprintId] = React.useState("");
  const [parentId, setParentId] = React.useState("");
  const [labelIds, setLabelIds] = React.useState<string[]>([]);
  const [estimate, setEstimate] = React.useState<number | undefined>();
  const [smartText, setSmartText] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const isOpen = open ?? internalOpen;
  const changeOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const reset = () => {
    setTitle("");
    setDescription("");
    setSmartText("");
    setErrors({});
    setFormError("");
    setEstimate(undefined);
  };
  const suggest = () => {
    const text = smartText.trim();
    if (!text) return;
    const suggested = text.split("\n")[0]?.slice(0, 80) ?? "New issue";
    toast.info("AI suggestion", { description: `Suggested title: ${suggested}. Review before creating.` });
    if (!title) setTitle(suggested);
    if (!description) setDescription(text);
  };
  const create = async () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setErrors({ title: "A summary is required" });
      return;
    }
    const draft: NewIssueDraft = {
      projectKey: key,
      type,
      priority,
      title: trimmed,
      description: description.trim(),
      assigneeId: assigneeId || null,
      sprintId: sprintId || null,
      parentId: parentId || null,
      labelIds,
      estimate,
    };
    if (!workspaceId || !key) {
      onCreate?.(draft);
      reset();
      changeOpen(false);
      return;
    }
    setBusy(true);
    setErrors({});
    setFormError("");
    const result: ActionResult<unknown> = await createIssueAction({
      workspaceId,
      projectKey: key,
      title: draft.title,
      type,
      priority,
      assigneeId: draft.assigneeId,
      sprintId: draft.sprintId,
      parentId: draft.parentId,
      labelIds,
      description: draft.description,
      ...(estimate === undefined ? {} : { estimate }),
    });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.error.fields ?? {});
      setFormError(result.error.message);
      return;
    }
    toast.success("Issue created");
    onCreate?.(draft);
    reset();
    changeOpen(false);
    router.refresh();
  };
  const fieldError = (name: string) => errors[name] && <span className="text-xs text-destructive">{errors[name]}</span>;

  return (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
      {trigger || children ? <DialogTrigger asChild>{trigger ?? children}</DialogTrigger> : null}
      <DialogContent data-slot="create-issue-dialog" className={cn("max-h-[90vh] overflow-y-auto sm:max-w-xl", className)}>
        <DialogHeader>
          <DialogTitle>Create issue</DialogTitle>
          <DialogDescription>Describe the work. Smart create can suggest the details for you.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-project`}>Project</Label>
            <Input
              id={`${id}-project`}
              value={key}
              onChange={(event) => setKey(event.target.value.toUpperCase())}
              placeholder="KEY"
              list={`${id}-projects`}
            />
            <datalist id={`${id}-projects`}>
              {(projects ?? []).map((item) => (
                <option key={item.key} value={item.key} />
              ))}
            </datalist>
            {fieldError("projectKey")}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-type`}>Type</Label>
            <Select value={type} onValueChange={(value) => setType(value as IssueType)}>
              <SelectTrigger id={`${id}-type`} aria-label="Type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["task", "story", "bug", "epic"] as IssueType[]).map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-summary`}>Summary</Label>
          <Input
            id={`${id}-summary`}
            aria-invalid={Boolean(errors.title)}
            placeholder="What needs to be done?"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          {fieldError("title")}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-description`}>Description</Label>
          <Textarea
            id={`${id}-description`}
            placeholder="Add context, acceptance criteria, links…"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label>Assignee</Label>
            <AssigneePicker users={people} value={assigneeId} onValueChange={setAssigneeId} className="w-full border border-border" />
            {fieldError("assigneeId")}
          </div>
          <div className="grid gap-1.5">
            <Label>Priority</Label>
            <Select value={priority} onValueChange={(value) => setPriority(value as Priority)}>
              <SelectTrigger aria-label="Priority">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["highest", "high", "medium", "low"] as Priority[]).map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label>Sprint</Label>
            <SprintPicker sprints={sprints} value={sprintId} onValueChange={setSprintId} className="w-full border border-border" />
          </div>
          <div className="grid gap-1.5">
            <Label>Estimate</Label>
            <EstimatePicker value={estimate} onValueChange={setEstimate} className="w-full border border-border" />
          </div>
          <div className="grid gap-1.5">
            <Label>Labels</Label>
            <LabelsPicker labels={labels} value={labelIds} onValueChange={setLabelIds} className="w-full border border-border" />
          </div>
          <div className="grid gap-1.5">
            <Label>Parent</Label>
            <ParentPicker parents={parents} value={parentId} onValueChange={setParentId} className="w-full border border-border" />
            {fieldError("parentId")}
          </div>
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted p-3">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <span className="text-sm font-medium">Smart create</span>
          </div>
          <Textarea
            aria-label="Smart create prompt"
            placeholder="Paste rough notes, a bug report or an email…"
            value={smartText}
            onChange={(event) => setSmartText(event.target.value)}
            className="min-h-12 bg-card"
          />
          <Button type="button" size="sm" variant="secondary" disabled={!smartText.trim()} onClick={suggest} className="self-start">
            <Sparkles className="size-4" /> Suggest fields
          </Button>
        </div>
        {formError && (
          <p role="alert" className="text-xs text-destructive">
            {formError}
          </p>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={() => changeOpen(false)}>
            Cancel
          </Button>
          <Button disabled={!title.trim() || busy} onClick={() => void create()}>
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { CreateIssueDialog };
