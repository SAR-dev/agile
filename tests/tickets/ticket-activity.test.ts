import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { activityFrom } from "@/components/tickets/ticket-activity";
import { eventRefs } from "@/lib/tickets/event-refs";
import type { TicketEvent } from "@/lib/tickets/types";
import en from "@/messages/en.json";

type Translators = Parameters<typeof activityFrom>[3];
type EnumTranslators = Parameters<typeof activityFrom>[4];

const t = createTranslator({ locale: "en", messages: en, namespace: "tickets" }) as unknown as Translators;
const te = createTranslator({ locale: "en", messages: en, namespace: "enums" }) as unknown as EnumTranslators;

const rafi = { id: "u-rafi", name: "Rafi" };
const SPRINT_A = "11111111-1111-4111-8111-111111111111";
const SPRINT_B = "22222222-2222-4222-8222-222222222222";
const GONE = "33333333-3333-4333-8333-333333333333";
const LABEL = "44444444-4444-4444-8444-444444444444";

function event(type: string, payload: Record<string, unknown>, names: Record<string, string> = {}, id = "1"): TicketEvent {
  return { id, actor: rafi, type, payload, createdAt: "2026-12-20T09:44:00.000Z", names };
}

function words(input: TicketEvent) {
  const [entry] = activityFrom([input], [], "en", t, te);
  return entry ? [entry.action, entry.detail].filter(Boolean).join(" ") : "";
}

describe("activityFrom", () => {
  it("words comment thread events with the excerpt, never as a bare update", () => {
    const names = { [GONE]: "Ship on Friday" };
    for (const [type, sentence] of [
      ["comment_resolved", "closed a comment thread"],
      ["comment_reopened", "reopened a comment thread"],
      ["comment_pinned", "pinned a comment as the summary"],
      ["comment_unpinned", "unpinned the summary comment"],
    ] as const) {
      expect(eventRefs(type, { commentId: GONE })).toEqual([{ kind: "comment", id: GONE }]);
      expect(words(event(type, { commentId: GONE }, names))).toBe(`${sentence} Ship on Friday`);
      expect(words(event(type, { commentId: GONE }))).toBe(`${sentence} a deleted comment`);
    }
  });

  it("words a field change as one sentence with the values after it", () => {
    expect(words(event("field_changed", { field: "priority", from: "medium", to: "high" }))).toBe("changed Priority Medium → High");
  });

  it("keeps the timestamp as an ISO instant and the actor as given", () => {
    const [entry] = activityFrom([event("created", { type: "task", title: "x" })], [], "en", t, te);
    expect(entry?.at).toBe("2026-12-20T09:44:00.000Z");
    expect(entry?.actor).toEqual(rafi);
    expect(entry?.standalone).toBe(true);
  });

  it("names sprints, releases, components and parents from the resolved names", () => {
    const names = { [SPRINT_A]: "Sprint 4", [SPRINT_B]: "Sprint 5" };
    expect(words(event("field_changed", { field: "sprintId", from: SPRINT_A, to: SPRINT_B }, names))).toBe(
      "changed Sprint Sprint 4 → Sprint 5",
    );
    expect(words(event("field_changed", { field: "sprintId", from: null, to: SPRINT_B }, names))).toBe("changed Sprint none → Sprint 5");
  });

  it("reads old parent_changed and sprint_changed rows the same way", () => {
    const names = { [SPRINT_B]: "Sprint 5" };
    expect(words(event("sprint_changed", { from: null, to: SPRINT_B }, names))).toBe("changed Sprint none → Sprint 5");
  });

  it("never says Someone or shows a raw id for a record that is gone", () => {
    const text = words(event("field_changed", { field: "sprintId", from: GONE, to: SPRINT_B }, { [SPRINT_B]: "Sprint 5" }));
    expect(text).toBe("changed Sprint unknown → Sprint 5");
    expect(text.toLowerCase()).not.toContain("someone");
    expect(text).not.toContain(GONE);
  });

  it("resolves a person from the page's people list when the server sent no names", () => {
    const [entry] = activityFrom(
      [event("field_changed", { field: "assigneeId", from: null, to: "u-ana" })],
      [{ id: "u-ana", name: "Ana" }],
      "en",
      t,
      te,
    );
    expect(entry?.detail).toBe("none → Ana");
  });

  it("shows label names", () => {
    expect(words(event("label_added", { labelId: LABEL }, { [LABEL]: "frontend" }))).toBe("added label frontend");
    expect(words(event("label_removed", { labelId: LABEL }, { [LABEL]: "frontend" }))).toBe("removed label frontend");
    expect(words(event("label_added", { labelId: LABEL }))).toBe("added a label");
  });

  it("shows the logged time for worklogs", () => {
    expect(words(event("worklog_added", { worklogId: "w", minutes: 90 }))).toBe("logged 1h 30m");
    expect(words(event("worklog_removed", { worklogId: "w", minutes: 45 }))).toBe("removed 45m of logged time");
  });

  it("shows attachment and dev link titles", () => {
    expect(words(event("attachment_added", { filename: "login.png" }))).toBe("attached login.png");
    expect(words(event("dev_link_added", { title: "Fix login (#12)" }))).toBe("linked Fix login (#12)");
  });

  it("keeps long values out: a description edit has no before or after", () => {
    const text = words(event("field_changed", { field: "description", from: "a".repeat(500), to: "b".repeat(500) }));
    expect(text).toBe("edited the description");
  });

  it("cuts a long title so it cannot fill the row", () => {
    const [entry] = activityFrom([event("field_changed", { field: "title", from: "Short", to: "x".repeat(200) })], [], "en", t, te);
    expect(entry?.detail?.length).toBeLessThan(80);
    expect(entry?.detail?.endsWith("…")).toBe(true);
  });

  it("words status keys and dates", () => {
    expect(words(event("status_changed", { field: "status", from: "todo", to: "in_review" }))).toBe("changed Status To do → In review");
    expect(words(event("field_changed", { field: "dueDate", from: null, to: "2026-03-10" }))).toBe("changed Due date none → Mar 10");
  });

  it("words delete and restore", () => {
    expect(words(event("deleted", { field: "deleted", from: false, to: true }))).toBe("deleted this ticket");
    expect(words(event("deleted", { field: "deleted", from: true, to: false }))).toBe("restored this ticket");
  });

  it("uses a plain sentence for an event it does not know, never the raw type", () => {
    expect(words(event("something_new", {}))).toBe("updated this ticket");
  });

  it("uses the label a custom field carries", () => {
    expect(words(event("field_changed", { field: "custom:severity", label: "Severity", from: "minor", to: "major" }))).toBe(
      "changed Severity minor → major",
    );
  });
});

describe("activityFrom additional event kinds", () => {
  it("words every event kind that carries its own sentence", () => {
    expect(words(event("comment_added", {}))).toBe("commented");
    expect(words(event("link_added", { ticketKey: "ENG-7" }))).toBe("linked ENG-7");
    expect(words(event("link_added", {}))).toBe("linked an ticket");
    expect(words(event("link_removed", { ticketKey: "ENG-7" }))).toBe("unlinked ENG-7");
    expect(words(event("link_removed", {}))).toBe("unlinked an ticket");
    expect(words(event("attachment_added", { filename: "spec.pdf" }))).toBe("attached spec.pdf");
    expect(words(event("attachment_added", {}))).toBe("attached a file");
    expect(words(event("worklog_added", { minutes: 90 }))).toBe("logged 1h 30m");
    expect(words(event("worklog_removed", { minutes: 45 }))).toBe("removed 45m of logged time");
    expect(words(event("worklog_added", {}))).toBe("updated this ticket");
    expect(words(event("checklist_changed", { action: "added", label: "Step 1" }))).toContain("Step 1");
    expect(words(event("checklist_changed", { action: "removed", label: "Step 1" }))).toContain("Step 1");
    expect(words(event("checklist_changed", { action: "moved", label: "Step 1" }))).toContain("Step 1");
    expect(words(event("checklist_changed", { action: "toggled", label: "Step 1", done: true }))).toContain("checked off");
    expect(words(event("checklist_changed", { action: "toggled", label: "Step 1", done: false }))).toContain("unchecked");
    expect(words(event("checklist_changed", { action: "other", label: "Step 1" }))).toContain("Step 1");
    expect(words(event("dev_link_added", { title: "PR #1" }))).toContain("PR #1");
    expect(words(event("dev_link_removed", {}))).toContain("a development link");
    expect(words(event("dev_link_updated", { title: "PR #2" }))).toContain("PR #2");
  });

  it("marks standalone entries for creation, deletion and comment-thread events", () => {
    const events = [
      event("created", {}, {}, "1"),
      event("deleted", { to: false }, {}, "2"),
      event("comment_resolved", { commentId: GONE }, {}, "3"),
      event("field_changed", { field: "priority", from: "low", to: "high" }, {}, "4"),
    ];
    const entries = activityFrom(events, [], "en", t, te);
    expect(entries.map((entry) => entry.standalone)).toEqual([true, true, true, undefined]);
    expect(entries[1]?.action).toBe("restored this ticket");
  });

  it("formats boolean, number and array payload values without leaking ids", () => {
    expect(words(event("field_changed", { field: "title", to: true }))).toContain("yes");
    expect(words(event("field_changed", { field: "title", to: false }))).toContain("no");
    expect(words(event("field_changed", { field: "estimate", to: 5 }))).toContain("5");
    expect(words(event("field_changed", { field: "title", to: [] }))).toContain("none");
    expect(words(event("field_changed", { field: "title", to: ["alpha", "beta"] }))).toContain("alpha, beta");
    const long = words(event("field_changed", { field: "title", to: ["a".repeat(40), "b".repeat(40)] }));
    expect(long).toContain("…");
  });

  it("translates every status, priority and type enum key", () => {
    for (const value of [
      "todo",
      "in_progress",
      "done",
      "highest",
      "high",
      "medium",
      "low",
      "lowest",
      "story",
      "bug",
      "task",
      "epic",
      "subtask",
    ]) {
      expect(words(event("field_changed", { field: "status", to: value }))).not.toContain(value);
    }
    expect(words(event("field_changed", { field: "status", to: "in_review" }))).toContain("In review");
  });

  it("handles a field change with no before value or no after value", () => {
    expect(words(event("field_changed", { field: "priority", to: "high" }))).toBe("changed Priority High");
    expect(words(event("field_changed", { field: "priority", from: "low" }))).toBe("changed Priority");
    expect(words(event("field_changed", { field: "description", from: "a", to: "b" }))).toBe("edited the description");
    expect(words(event("field_changed", { field: "rank", from: 1, to: 2 }))).toBe("changed Rank");
  });

  it("falls back to a readable label for unknown and custom fields", () => {
    expect(words(event("field_changed", { field: "some_custom_key", to: "value" }))).toContain("Some custom key");
    expect(words(event("field_changed", { field: "custom:urgency", label: "Urgency", to: "High" }))).toContain("Urgency");
    expect(words(event("field_changed", { field: "custom:urgency", to: "High" }))).toContain("Urgency");
    expect(words(event("field_changed", { field: "triage", to: false }))).toBe("triaged this ticket");
    expect(words(event("unknown_event", {}))).toBe("updated this ticket");
  });
});

describe("eventRefs", () => {
  it("collects the ids a payload names", () => {
    expect(eventRefs("field_changed", { field: "sprintId", from: SPRINT_A, to: SPRINT_B })).toEqual([
      { kind: "sprint", id: SPRINT_A },
      { kind: "sprint", id: SPRINT_B },
    ]);
    expect(eventRefs("label_added", { labelId: LABEL })).toEqual([{ kind: "label", id: LABEL }]);
    expect(eventRefs("sprint_changed", { from: null, to: SPRINT_B })).toEqual([{ kind: "sprint", id: SPRINT_B }]);
  });

  it("ignores values that are not ids and fields that name no record", () => {
    expect(eventRefs("field_changed", { field: "sprintId", from: "not-an-id", to: null })).toEqual([]);
    expect(eventRefs("field_changed", { field: "priority", from: "low", to: "high" })).toEqual([]);
    expect(eventRefs("created", { title: "x" })).toEqual([]);
  });
});
