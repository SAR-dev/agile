import type { IssueType, Priority } from "@/components/ui/issue-meta";
import type { StatusCategory } from "@/components/ui/lozenge";

export type IssuePerson = { id: string; name: string; avatarUrl?: string | null };
/** The database sprint states; `planned` was previously called `future` here. */
export type SprintOption = { id: string; name: string; state?: "planned" | "active" | "completed" };
export type LabelOption = { id: string; name: string; color?: string };
export type ParentOption = { id: string; projectKey: string; number: number; title: string };
export type ReleaseOption = { id: string; name: string };
export type ComponentOption = { id: string; name: string };

/** The database enums are wider than the visual set; narrow them before rendering. */
export function toIssueType(value: string): IssueType {
  return value === "story" || value === "bug" || value === "epic" || value === "subtask" ? value : "task";
}
export function toPriority(value: string): Priority {
  return value === "highest" || value === "high" || value === "low" || value === "lowest" ? value : "medium";
}
/** Legacy status key → reporting category (mock/demo data still carries old keys). */
export function toStatus(value: string): StatusCategory {
  return value === "done" ? "done" : value === "in_progress" ? "doing" : "todo";
}
