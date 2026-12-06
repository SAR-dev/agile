"use client";

import { Sparkles } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import type { IssueType, Priority } from "@/components/ui/issue-meta";
import { Label } from "@/components/ui/label";
import { AiDraftLozenge } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type NewIssueDraft = { projectKey: string; type: IssueType; priority: Priority; title: string; description: string };

type CreateIssueDialogProps = {
  children?: React.ReactNode;
  onCreate?: (draft: NewIssueDraft) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

/** Create form with a plain-language "smart create" area and an editable AI draft. */
function CreateIssueDialog({ children, onCreate, open, onOpenChange, className }: CreateIssueDialogProps) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [projectKey, setProjectKey] = React.useState("ENG");
  const [type, setType] = React.useState<IssueType>("task");
  const [priority, setPriority] = React.useState<Priority>("medium");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [smartText, setSmartText] = React.useState("");
  const [draft, setDraft] = React.useState<string | null>(null);
  const isOpen = open ?? internalOpen;
  const changeOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const generate = () => {
    const text = smartText.trim();
    if (text) setDraft(text);
  };
  const acceptDraft = () => {
    const text = draft ?? "";
    if (!title) setTitle(text.split("\n")[0]?.slice(0, 80) ?? "New issue");
    if (!description) setDescription(text);
    setDraft(null);
    setSmartText("");
  };
  const create = () => {
    if (!title.trim()) return;
    onCreate?.({ projectKey, type, priority, title: title.trim(), description: description.trim() });
    setTitle("");
    setDescription("");
    setSmartText("");
    setDraft(null);
    changeOpen(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
      {children ? <DialogTrigger asChild>{children}</DialogTrigger> : null}
      <DialogContent data-slot="create-issue-dialog" className={cn("sm:max-w-xl", className)}>
        <DialogHeader>
          <DialogTitle>Create issue</DialogTitle>
          <DialogDescription>Describe the work. Smart create can draft the details for you.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="create-project">Project</Label>
            <Select value={projectKey} onValueChange={setProjectKey}>
              <SelectTrigger id="create-project" aria-label="Project">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ENG">ENG</SelectItem>
                <SelectItem value="DES">DES</SelectItem>
                <SelectItem value="OPS">OPS</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="create-type">Type</Label>
            <Select value={type} onValueChange={(value) => setType(value as IssueType)}>
              <SelectTrigger id="create-type" aria-label="Type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["story", "bug", "task", "epic"] as IssueType[]).map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="create-priority">Priority</Label>
            <Select value={priority} onValueChange={(value) => setPriority(value as Priority)}>
              <SelectTrigger id="create-priority" aria-label="Priority">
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
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="create-summary">Summary</Label>
          <Input
            id="create-summary"
            placeholder="What needs to be done?"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="create-description">Description</Label>
          <Textarea
            id="create-description"
            placeholder="Add context, acceptance criteria, links…"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted p-3">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <span className="text-sm font-medium">Smart create</span>
            <AiDraftLozenge />
          </div>
          <Textarea
            aria-label="Smart create prompt"
            placeholder="Describe the issue in plain language, for example: users cannot paste a login code"
            value={smartText}
            onChange={(event) => setSmartText(event.target.value)}
            className="min-h-12 bg-card"
          />
          {draft ? (
            <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-2">
              <p className="text-sm">{draft}</p>
              <div className="flex gap-2">
                <Button type="button" size="sm" onClick={acceptDraft}>
                  Accept
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSmartText(draft);
                    setDraft(null);
                  }}
                >
                  Edit
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
                  Discard
                </Button>
              </div>
            </div>
          ) : (
            <Button type="button" size="sm" variant="secondary" disabled={!smartText.trim()} onClick={generate}>
              <Sparkles className="size-4" /> Generate draft
            </Button>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => changeOpen(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={!title.trim()} onClick={create}>
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { CreateIssueDialog };
