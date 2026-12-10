"use client";

import { Paperclip, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createIssueAction, createIssueOptionsAction } from "@/app/actions/issues";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { IssueType, Priority } from "@/components/ui/issue-meta";
import { Label } from "@/components/ui/label";
import type { StatusKey } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useValidateFile } from "@/components/uploads/upload-queue";
import type { ActionResult } from "@/lib/action-result";
import { namedCopy, screenshotFileName, uploadIssueFile } from "@/lib/attachments/upload-client";
import { plainEditorJson as toPlainEditorJson } from "@/lib/editor/plain-json";
import { formatBytes } from "@/lib/format/bytes";
import { isEmptyDescription } from "@/lib/issues/description";
import { cn, formatIssueKey } from "@/lib/utils";
import { useIssueRefresh } from "./issue-refresh";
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

function EditorLoading() {
  const t = useTranslations("editor");
  return <div className="min-h-24 rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground">{t("loading")}</div>;
}

/** The rich editor is heavy; load it only once the dialog is actually open. */
const DescriptionEditor = dynamic(() => import("@/components/wiki/editor-shell").then((module) => module.EditorShell), {
  ssr: false,
  loading: () => <EditorLoading />,
});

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

/** Everything the form remembers per project, so a half-finished issue survives a mis-click. */
type StoredDraft = {
  title: string;
  descriptionJson: Record<string, unknown> | null;
  type: IssueType;
  priority: Priority;
  assigneeId: string;
  sprintId: string;
  parentId: string;
  labelIds: string[];
  estimate: number | null;
};

const EMPTY_DRAFT: StoredDraft = {
  title: "",
  descriptionJson: null,
  type: "task",
  priority: "medium",
  assigneeId: "",
  sprintId: "",
  parentId: "",
  labelIds: [],
  estimate: null,
};

function draftKey(workspaceId: string, projectKey: string): string {
  return `agile:issue-draft:${workspaceId}:${projectKey}`;
}

function readDraft(workspaceId: string, projectKey: string): StoredDraft {
  try {
    const raw = window.localStorage.getItem(draftKey(workspaceId, projectKey));
    if (!raw) return { ...EMPTY_DRAFT };
    const parsed = JSON.parse(raw) as Partial<StoredDraft>;
    return { ...EMPTY_DRAFT, ...parsed, labelIds: Array.isArray(parsed.labelIds) ? parsed.labelIds : [] };
  } catch {
    return { ...EMPTY_DRAFT };
  }
}

function writeDraft(workspaceId: string, projectKey: string, draft: StoredDraft): void {
  try {
    window.localStorage.setItem(draftKey(workspaceId, projectKey), JSON.stringify(draft));
  } catch {
    // Storage can be full or blocked; the form keeps working without it.
  }
}

function clearDraft(workspaceId: string, projectKey: string): void {
  try {
    window.localStorage.removeItem(draftKey(workspaceId, projectKey));
  } catch {
    // Nothing to do.
  }
}

/** The dialog opens on a workspace route, so the slug is already in the URL. */
function workspaceSlugFromPath(): string | null {
  const parts = window.location.pathname.split("/").filter(Boolean);
  return parts[0] === "w" && parts[1] ? parts[1] : null;
}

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
  /** Board column "Create" starts the issue in that column's status. */
  defaultStatus?: StatusKey;
  /** Backlog section "Create" starts the issue in that sprint. */
  defaultSprintId?: string;
  /** The epics page creates epics and nothing else. */
  defaultType?: IssueType;
  /** "Add child" opens the dialog already parented to this issue. */
  defaultParentId?: string;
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
  projects = [],
  people = [],
  sprints = [],
  labels = [],
  parents = [],
  defaultStatus,
  defaultSprintId,
  defaultType,
  defaultParentId,
  className,
}: CreateIssueDialogProps) {
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const validateFile = useValidateFile();
  const issueTypeLabels: Record<IssueType, string> = {
    story: te("issueType.story"),
    bug: te("issueType.bug"),
    task: te("issueType.task"),
    epic: te("issueType.epic"),
    subtask: te("issueType.subtask"),
  };
  const priorityLabels: Record<Priority, string> = {
    highest: te("priority.highest"),
    high: te("priority.high"),
    medium: te("priority.medium"),
    low: te("priority.low"),
    lowest: te("priority.lowest"),
  };
  const router = useRouter();
  const refresh = useIssueRefresh();
  const id = React.useId();
  const summaryRef = React.useRef<HTMLInputElement>(null);
  const editorRef = React.useRef<{ getJSON: () => Record<string, unknown>; getText: () => string } | null>(null);
  const createdRef = React.useRef(false);

  const [internalOpen, setInternalOpen] = React.useState(false);
  const isOpen = open ?? internalOpen;
  const [key, setKey] = React.useState(projectKey ?? "");
  const [type, setType] = React.useState<IssueType>(defaultType ?? "task");
  const [priority, setPriority] = React.useState<Priority>("medium");
  const [title, setTitle] = React.useState("");
  const [assigneeId, setAssigneeId] = React.useState("");
  const [sprintId, setSprintId] = React.useState(defaultSprintId ?? "");
  const [parentId, setParentId] = React.useState("");
  const [labelIds, setLabelIds] = React.useState<string[]>([]);
  const [estimate, setEstimate] = React.useState<number | null>(null);
  // The live document, updated on every keystroke (for the draft). Kept apart from the
  // editor's seed so typing never feeds back into `setContent`.
  const [descriptionJson, setDescriptionJson] = React.useState<Record<string, unknown> | null>(null);
  // What the editor is (re)loaded with: a restored draft, or nothing.
  const [descriptionSeed, setDescriptionSeed] = React.useState<Record<string, unknown> | null>(null);
  const [staged, setStaged] = React.useState<{ id: number; file: File }[]>([]);
  const stagedSeq = React.useRef(0);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const [options, setOptions] = React.useState({
    projects,
    people,
    sprints,
    labels,
    parents,
  });
  const optionsRef = React.useRef(options);
  optionsRef.current = options;

  // Every entry point offers the same options: they are fetched for the selected
  // project whenever the dialog opens or the project changes.
  React.useEffect(() => {
    if (!isOpen || !workspaceId) return;
    let cancelled = false;
    void createIssueOptionsAction({ workspaceId, projectKey: key || null })
      .then((result) => {
        if (cancelled || !result.ok) return;
        setOptions(result.data);
        setKey((current) => {
          if (current && result.data.projects.some((project) => project.key === current)) return current;
          return projectKey ?? result.data.projects[0]?.key ?? current;
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isOpen, workspaceId, key, projectKey]);

  // Drafts are per project: opening the dialog restores what was typed, changing
  // project swaps to that project's draft, creating clears it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the per-call-site defaults are stable and must not re-run this
  React.useEffect(() => {
    if (!isOpen || !workspaceId || !key) return;
    const draft = readDraft(workspaceId, key);
    setTitle(draft.title);
    setDescriptionJson(draft.descriptionJson);
    setDescriptionSeed(draft.descriptionJson);
    setType(defaultType ?? draft.type);
    setPriority(draft.priority);
    setAssigneeId(draft.assigneeId);
    setSprintId(defaultSprintId ?? draft.sprintId);
    setParentId(defaultParentId ?? draft.parentId);
    setLabelIds(draft.labelIds);
    setEstimate(draft.estimate);
    setErrors({});
    setFormError("");
    setStaged([]);
  }, [isOpen, workspaceId, key]);

  const hasContent = Boolean(title.trim()) || !isEmptyDescription(descriptionJson);

  // Write the draft shortly after each change too, so a reload with the dialog still
  // open does not lose it. An empty form is never written, and closing still saves.
  React.useEffect(() => {
    if (!isOpen || !workspaceId || !key || createdRef.current || !hasContent) return;
    const timer = window.setTimeout(() => {
      writeDraft(workspaceId, key, {
        title,
        descriptionJson: isEmptyDescription(descriptionJson) ? null : descriptionJson,
        type,
        priority,
        assigneeId,
        sprintId,
        parentId,
        labelIds,
        estimate,
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [isOpen, workspaceId, key, hasContent, title, descriptionJson, type, priority, assigneeId, sprintId, parentId, labelIds, estimate]);

  const changeOpen = (next: boolean) => {
    if (!next && !createdRef.current && workspaceId && key && hasContent) {
      writeDraft(workspaceId, key, {
        title,
        descriptionJson: isEmptyDescription(descriptionJson) ? null : descriptionJson,
        type,
        priority,
        assigneeId,
        sprintId,
        parentId,
        labelIds,
        estimate,
      });
    }
    if (!next) createdRef.current = false;
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const reset = () => {
    setTitle("");
    setDescriptionJson(null);
    setDescriptionSeed(null);
    setErrors({});
    setFormError("");
    setEstimate(null);
    setAssigneeId("");
    setSprintId(defaultSprintId ?? "");
    setParentId("");
    setLabelIds([]);
    setType(defaultType ?? "task");
    setPriority("medium");
    setStaged([]);
  };

  /** Keeps every valid file and names the ones that were turned away. */
  const addFiles = (picked: File[]) => {
    const valid: File[] = [];
    const problems: string[] = [];
    for (const file of picked) {
      const problem = validateFile(file);
      if (problem) problems.push(problem);
      else valid.push(file);
    }
    if (problems.length > 0) {
      toast.error(problems.length === 1 ? (problems[0] ?? t("fileNotAdded")) : t("notAdded", { problems: problems.join("; ") }));
    }
    if (valid.length === 0) return;
    setStaged((current) => [
      ...current,
      ...valid.map((file) => {
        stagedSeq.current += 1;
        return { id: stagedSeq.current, file };
      }),
    ]);
  };

  /** Files are held here until the issue exists, then uploaded; a failure keeps the issue. */
  const uploadStaged = async (issueId: string, files: File[]) => {
    const failed: File[] = [];
    for (const file of files) {
      try {
        await uploadIssueFile(issueId, file);
      } catch {
        failed.push(file);
      }
    }
    if (failed.length > 0) {
      toast.error(t("filesNotUploaded", { failed: failed.length, total: files.length }), {
        action: {
          label: t("retry"),
          onClick: () => void uploadStaged(issueId, failed),
        },
      });
    }
  };

  // ProseMirror `attrs` are null-prototype objects, which the server-action
  // encoder replaces with "$T" — normalise through JSON before they cross the
  // action boundary (same as the issue view's save).
  const plainEditorJson = (): Record<string, unknown> | null => (editorRef.current ? toPlainEditorJson(editorRef.current) : null);

  const create = async () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setErrors({ title: t("summaryRequired") });
      summaryRef.current?.focus();
      return;
    }
    const json = plainEditorJson() ?? descriptionJson;
    const draft: NewIssueDraft = {
      projectKey: key,
      type,
      priority,
      title: trimmed,
      description: editorRef.current?.getText().trim() ?? "",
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
    const result: ActionResult<{ id: string; projectKey: string; number: number }> = await createIssueAction({
      workspaceId,
      projectKey: key,
      title: draft.title,
      type,
      priority,
      status: defaultStatus,
      assigneeId: draft.assigneeId,
      // Omit an unset sprint for children so the service can inherit the
      // parent's sprint; sending null explicitly would clear it.
      ...(draft.parentId && !draft.sprintId ? {} : { sprintId: draft.sprintId }),
      parentId: draft.parentId,
      labelIds,
      description: draft.description,
      descriptionJson: json ?? null,
      ...(estimate === null ? {} : { estimate }),
    });
    if (!result.ok) {
      setBusy(false);
      setErrors(result.error.fields ?? {});
      setFormError(result.error.message);
      return;
    }
    const createdKey = formatIssueKey(result.data.projectKey, result.data.number);
    // Finish staged uploads before offering the link to the new issue: navigating
    // away mid-upload would abort the pending files and leave the issue incomplete.
    if (staged.length > 0)
      await uploadStaged(
        result.data.id,
        staged.map((entry) => entry.file),
      );
    if (workspaceId && key) clearDraft(workspaceId, key);
    createdRef.current = true;
    onCreate?.(draft);
    reset();
    changeOpen(false);
    setBusy(false);
    refresh();
    showCreated(createdKey);
  };

  const showCreated = (createdKey: string) => {
    const slug = workspaceSlugFromPath();
    const href = slug ? `${window.location.origin}/w/${slug}/issues/${createdKey}` : null;
    toast.custom(
      (toastId) => (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm shadow-sm">
          <span className="font-mono text-xs font-medium">{t("createdKey", { key: createdKey })}</span>
          <span className="ml-auto flex gap-1.5">
            {href ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  toast.dismiss(toastId);
                  router.push(`/w/${slug}/issues/${createdKey}`);
                }}
              >
                {t("open")}
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                void navigator.clipboard?.writeText(href ?? createdKey);
                toast.success(t("linkCopied"));
              }}
            >
              {t("copyLink")}
            </Button>
          </span>
        </div>
      ),
      { duration: 6000 },
    );
  };

  const fieldError = (name: string) => errors[name] && <span className="text-xs text-destructive">{errors[name]}</span>;
  const activeProject = options.projects.find((project) => project.key === key);

  return (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
      {trigger || children ? <DialogTrigger asChild>{trigger ?? children}</DialogTrigger> : null}
      <DialogContent
        data-slot="create-issue-dialog"
        // The issue does not exist yet, so dropped and pasted files are staged and
        // uploaded after it is created. A child that already took the event (the
        // editor claiming a pasted image) has called preventDefault.
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes("Files")) event.preventDefault();
        }}
        onDrop={(event) => {
          if (event.defaultPrevented || event.dataTransfer.files.length === 0) return;
          event.preventDefault();
          addFiles(Array.from(event.dataTransfer.files));
        }}
        onPaste={(event) => {
          if (event.defaultPrevented || event.clipboardData.files.length === 0) return;
          event.preventDefault();
          addFiles(Array.from(event.clipboardData.files));
        }}
        onOpenAutoFocus={(event) => {
          // Summary is the one field every issue needs; start there, not on Project.
          event.preventDefault();
          summaryRef.current?.focus();
        }}
        className={cn(
          "flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl",
          "max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-xl",
          className,
        )}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void create();
          }
        }}
      >
        <DialogHeader className="px-5 pt-5 pb-3">
          <DialogTitle>{t("newIssueIn", { project: activeProject ? activeProject.key : "…" })}</DialogTitle>
          <DialogDescription>{t("newIssueHint")}</DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-5 pb-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-project`}>{t("project")}</Label>
              {options.projects.length > 0 ? (
                <Select value={key} onValueChange={setKey}>
                  <SelectTrigger id={`${id}-project`} aria-label={t("project")}>
                    <SelectValue placeholder={t("project")} />
                  </SelectTrigger>
                  <SelectContent>
                    {options.projects.map((project) => (
                      <SelectItem key={project.key} value={project.key}>
                        <span className="font-mono text-xs">{project.key}</span>
                        <span className="truncate text-muted-foreground">{project.name}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id={`${id}-project`}
                  value={key}
                  onChange={(event) => setKey(event.target.value.toUpperCase())}
                  placeholder={t("projectKeyPlaceholder")}
                  aria-label={t("project")}
                />
              )}
              {fieldError("projectKey")}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-type`}>{t("type")}</Label>
              <Select value={type} onValueChange={(value) => setType(value as IssueType)}>
                <SelectTrigger id={`${id}-type`} aria-label={t("type")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["task", "story", "bug", "epic", "subtask"] as IssueType[]).map((item) => (
                    <SelectItem key={item} value={item}>
                      {issueTypeLabels[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="mt-3 grid gap-1.5">
            <Label htmlFor={`${id}-summary`}>{t("summary")}</Label>
            <Input
              id={`${id}-summary`}
              ref={summaryRef}
              aria-invalid={Boolean(errors.title)}
              placeholder={t("summaryPlaceholder")}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void create();
                }
              }}
            />
            {fieldError("title")}
          </div>

          <div className="mt-3 grid gap-1.5">
            <Label htmlFor={`${id}-description`}>{t("description")}</Label>
            <DescriptionEditor
              content={descriptionSeed ?? undefined}
              placeholder={t("descriptionPlaceholder")}
              onReady={(editor) => {
                editorRef.current = editor;
              }}
              onChange={() => setDescriptionJson(plainEditorJson())}
              onUploadImage={async (file) => {
                // No issue yet to upload to: the image becomes a staged attachment.
                addFiles([namedCopy(file, screenshotFileName(new Date()))]);
                return null;
              }}
            />
            <p className="text-[11px] text-muted-foreground">{t("imagesAttachedNotInline")}</p>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>{t("assignee")}</Label>
              <AssigneePicker
                users={options.people}
                value={assigneeId}
                onValueChange={setAssigneeId}
                className="w-full border border-border"
              />
              {fieldError("assigneeId")}
            </div>
            <div className="grid gap-1.5">
              <Label>{t("priority")}</Label>
              <Select value={priority} onValueChange={(value) => setPriority(value as Priority)}>
                <SelectTrigger aria-label={t("priority")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["highest", "high", "medium", "low", "lowest"] as Priority[]).map((item) => (
                    <SelectItem key={item} value={item}>
                      {priorityLabels[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>{t("sprint")}</Label>
              <SprintPicker
                sprints={options.sprints}
                value={sprintId}
                onValueChange={setSprintId}
                className="w-full border border-border"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>{t("estimate")}</Label>
              <EstimatePicker value={estimate} onValueChange={setEstimate} className="w-full border border-border" />
            </div>
            <div className="grid gap-1.5">
              <Label>{t("labelsField")}</Label>
              <LabelsPicker labels={options.labels} value={labelIds} onValueChange={setLabelIds} className="w-full border border-border" />
            </div>
            <div className="grid gap-1.5">
              <Label>{t("parent")}</Label>
              <ParentPicker
                parents={options.parents}
                value={parentId}
                onValueChange={setParentId}
                className="w-full border border-border"
              />
              {fieldError("parentId")}
            </div>
          </div>

          <div className="mt-3 grid gap-1.5">
            <Label htmlFor={`${id}-files`}>{t("attachments")}</Label>
            <div className="flex items-center gap-2 rounded-lg border border-dashed border-border-strong px-3 py-2">
              <Paperclip className="size-4 text-muted-foreground" aria-hidden="true" />
              <label htmlFor={`${id}-files`} className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
                {t("dropPasteBrowse")}
              </label>
              <input
                id={`${id}-files`}
                type="file"
                multiple
                className="sr-only"
                onChange={(event) => {
                  const picked = Array.from(event.target.files ?? []);
                  if (picked.length > 0) addFiles(picked);
                  event.target.value = "";
                }}
              />
            </div>
            {staged.length > 0 ? (
              <ul className="flex flex-col gap-1.5">
                {staged.map((entry) => (
                  <li key={entry.id} className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{entry.file.name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{formatBytes(entry.file.size)}</span>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("removeFile", { name: entry.file.name })}
                      onClick={() => setStaged((current) => current.filter((item) => item.id !== entry.id))}
                    >
                      <X className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="text-[11px] text-muted-foreground">{t("uploadedAfterCreate")}</p>
          </div>

          {formError ? (
            <p role="alert" className="mt-3 text-xs text-destructive">
              {formError}
            </p>
          ) : null}
        </div>

        <DialogFooter className="border-t border-border px-5 py-3">
          <Button variant="secondary" onClick={() => changeOpen(false)}>
            {t("cancel")}
          </Button>
          <Button disabled={!title.trim() || busy} onClick={() => void create()}>
            {busy ? t("creating") : t("createIssue")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { CreateIssueDialog };
