import type { Priority, TicketType } from "@/components/ui/ticket-meta";

/** Sample sprint behind the landing sketches, so every "Sprint 4" total on the page agrees. */
const card = (number: number, titleKey: string, type: TicketType, priority: Priority, points: number, assignee: string) => ({
  number,
  titleKey,
  type,
  priority,
  points,
  assignee,
  blocked: titleKey === "retryUploads",
});

const AIKO = "Aiko Tanaka";
const SAM = "Sam Lee";
const PRIYA = "Priya Nair";
const KEN = "Ken Mori";

export const SPRINT_COLUMNS = [
  {
    status: "todo",
    bar: "border-status-todo-bar",
    cards: [
      card(12, "reviewInvite", "task", "medium", 2, AIKO),
      card(16, "planSprint", "task", "high", 1, KEN),
      card(19, "auditFilters", "story", "low", 3, SAM),
      card(23, "darkLinks", "bug", "medium", 2, PRIYA),
    ],
  },
  {
    status: "in_progress",
    bar: "border-status-progress-bar",
    cards: [
      card(8, "dragBacklog", "story", "high", 5, PRIYA),
      card(9, "retryUploads", "bug", "highest", 2, AIKO),
      card(17, "mentionEmail", "story", "medium", 3, KEN),
    ],
  },
  {
    status: "in_review",
    bar: "border-status-progress-bar",
    cards: [
      card(11, "codeInput", "story", "medium", 3, PRIYA),
      card(14, "burndown", "task", "low", 2, SAM),
      card(21, "sessionList", "story", "medium", 3, AIKO),
    ],
  },
  {
    status: "testing",
    bar: "border-status-progress-bar",
    cards: [card(13, "webhookRetry", "bug", "high", 3, KEN), card(18, "jaCopy", "task", "medium", 1, AIKO)],
  },
  {
    status: "ready",
    bar: "border-status-progress-bar",
    cards: [card(10, "searchRank", "story", "medium", 5, SAM), card(7, "inviteExpiry", "task", "low", 2, PRIYA)],
  },
  {
    status: "done",
    bar: "border-status-done-bar",
    cards: [
      card(4, "connectSmtp", "task", "medium", 1, SAM),
      card(15, "exportReport", "story", "low", 3, SAM),
      card(5, "backupDocs", "task", "medium", 2, KEN),
      card(6, "healthPage", "story", "high", 5, AIKO),
    ],
  },
] as const;

const sum = (cards: readonly { points: number }[]) => cards.reduce((total, { points }) => total + points, 0);

export const SPRINT = {
  done: sum(SPRINT_COLUMNS.flatMap((col) => (col.status === "done" ? [...col.cards] : []))),
  total: sum(SPRINT_COLUMNS.flatMap((col) => [...col.cards])),
};
