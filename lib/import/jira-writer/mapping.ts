import { htmlToTiptap } from "@/lib/import/convert/html-to-tiptap";
import { wikiMarkupToHtml } from "@/lib/import/convert/wiki-markup";

type TicketStatus = "todo" | "in_progress" | "done";
type TicketPriority = "highest" | "high" | "medium" | "low" | "lowest";
type TicketType = "epic" | "story" | "task" | "bug" | "subtask";

export const STATUS: Record<string, TicketStatus> = {
  "to do": "todo",
  open: "todo",
  backlog: "todo",
  "in progress": "in_progress",
  "in review": "in_progress",
  done: "done",
  closed: "done",
  resolved: "done",
};
export const PRIORITY: Record<string, TicketPriority> = {
  highest: "highest",
  blocker: "highest",
  critical: "highest",
  high: "high",
  major: "high",
  medium: "medium",
  normal: "medium",
  low: "low",
  minor: "low",
  lowest: "lowest",
  trivial: "lowest",
};
export const TYPE: Record<string, TicketType> = {
  epic: "epic",
  story: "story",
  bug: "bug",
  task: "task",
  improvement: "task",
  "sub-task": "subtask",
  subtask: "subtask",
};

export function richText(source: string): { json: unknown; text: string } {
  const { html } = wikiMarkupToHtml(source);
  const { json } = htmlToTiptap(html);
  const text = json.content
    .map((block) => (block.content ?? []).map((node) => node.text ?? "").join(""))
    .join(" ")
    .trim();
  return { json, text };
}
