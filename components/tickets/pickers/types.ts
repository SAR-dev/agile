import type { Priority } from "@/components/ui/ticket-meta";

export type TicketPerson = {
  id: string;
  name: string;
  avatarUrl?: string | null;
  /** Deactivated accounts stay listed, to name history and filters, but assignee pickers do not offer them. */
  deactivated?: boolean;
};
/** The database sprint states; `planned` was previously called `future` here. */
export type SprintOption = { id: string; name: string; state?: "planned" | "active" | "completed" };
export type LabelOption = { id: string; name: string; color?: string };
export type ParentOption = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  type?: string;
  typeColor?: string;
  typeName?: string;
};
export type ReleaseOption = { id: string; name: string };
export type ComponentOption = { id: string; name: string };

/** The database enums are wider than the visual set; narrow them before rendering. */
export function toPriority(value: string): Priority {
  return value === "highest" || value === "high" || value === "low" || value === "lowest" ? value : "medium";
}
/** Legacy status key → reporting category (mock/demo data still carries old keys). */
