import type { Priority } from "@/components/ui/issue-meta";

export type NewIssueDraft = {
  projectKey: string;
  type: string;
  priority: Priority;
  title: string;
  description: string;
  assigneeId?: string | null;
  sprintId?: string | null;
  parentId?: string | null;
  labelIds?: string[];
  estimate?: number | null;
  customFields?: Record<string, unknown>;
  status?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
  releaseId?: string | null;
  componentId?: string | null;
  watcherIds?: string[];
};

/** Everything the form remembers per project, so a half-finished issue survives a mis-click. */
export type StoredDraft = {
  title: string;
  descriptionJson: Record<string, unknown> | null;
  type: string;
  priority: Priority;
  assigneeId: string;
  sprintId: string;
  parentId: string;
  labelIds: string[];
  estimate: number | null;
  customFields: Record<string, unknown>;
  status: string;
  startDate: string;
  dueDate: string;
  releaseId: string;
  componentId: string;
  watcherIds: string[];
};

export const EMPTY_DRAFT: StoredDraft = {
  title: "",
  descriptionJson: null,
  type: "task",
  priority: "medium",
  assigneeId: "",
  sprintId: "",
  parentId: "",
  labelIds: [],
  estimate: null,
  customFields: {},
  status: "",
  startDate: "",
  dueDate: "",
  releaseId: "",
  componentId: "",
  watcherIds: [],
};

export function draftKey(workspaceId: string, projectKey: string): string {
  return `agile:issue-draft:${workspaceId}:${projectKey}`;
}

export function readDraft(workspaceId: string, projectKey: string): StoredDraft {
  try {
    const raw = window.localStorage.getItem(draftKey(workspaceId, projectKey));
    if (!raw) return { ...EMPTY_DRAFT };
    const parsed = JSON.parse(raw) as Partial<StoredDraft>;
    return {
      ...EMPTY_DRAFT,
      ...parsed,
      labelIds: Array.isArray(parsed.labelIds) ? parsed.labelIds : [],
      watcherIds: Array.isArray(parsed.watcherIds) ? parsed.watcherIds : [],
      customFields: parsed.customFields && typeof parsed.customFields === "object" ? parsed.customFields : {},
    };
  } catch {
    return { ...EMPTY_DRAFT };
  }
}

export function writeDraft(workspaceId: string, projectKey: string, draft: StoredDraft): void {
  try {
    window.localStorage.setItem(draftKey(workspaceId, projectKey), JSON.stringify(draft));
  } catch {
    // Storage can be full or blocked; the form keeps working without it.
  }
}

export function clearDraft(workspaceId: string, projectKey: string): void {
  try {
    window.localStorage.removeItem(draftKey(workspaceId, projectKey));
  } catch {
    // Nothing to do.
  }
}

/** The dialog opens on a workspace route, so the slug is already in the URL. */
export function workspaceSlugFromPath(): string | null {
  const parts = window.location.pathname.split("/").filter(Boolean);
  return parts[0] === "w" && parts[1] ? parts[1] : null;
}
