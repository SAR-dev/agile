import type { Priority } from "@/components/ui/ticket-meta";

export type NewTicketDraft = {
  projectKey: string;
  type: string;
  priority: Priority;
  title: string;
  description?: string;
  assigneeId?: string | null;
  sprintId?: string | null;
  parentId?: string | null;
  dueDate?: string | null;
  estimate?: number | null;
  customFields?: Record<string, unknown>;
};

/** Everything the form remembers per project, so a half-finished ticket survives a mis-click. */
export type StoredDraft = {
  title: string;
  description: string;
  type: string;
  priority: Priority;
  assigneeId: string;
  sprintId: string;
  parentId: string;
  dueDate: string;
  estimate: number | null;
  customFields: Record<string, unknown>;
};

export const EMPTY_DRAFT: StoredDraft = {
  title: "",
  description: "",
  type: "task",
  priority: "medium",
  assigneeId: "",
  sprintId: "",
  parentId: "",
  dueDate: "",
  estimate: null,
  customFields: {},
};

export function draftKey(workspaceId: string, projectKey: string): string {
  return `agile:ticket-draft:${workspaceId}:${projectKey}`;
}

export function readDraft(workspaceId: string, projectKey: string): StoredDraft {
  try {
    const raw = window.localStorage.getItem(draftKey(workspaceId, projectKey));
    if (!raw) return { ...EMPTY_DRAFT };
    const parsed = JSON.parse(raw) as Partial<StoredDraft>;
    return {
      ...EMPTY_DRAFT,
      ...parsed,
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
