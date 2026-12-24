import { describe, expect, it } from "vitest";
import { toSearchParams } from "@/lib/search-params";
import { storedToParams } from "@/lib/tickets/saved-filters";
import {
  type BoardViewState,
  boardViewParams,
  decodeSavedViewChips,
  encodeSavedViewChips,
  parseBoardScope,
  parseBoardViewParams,
} from "@/lib/tickets/saved-view-params";

const FULL: BoardViewState = {
  scope: "backlog",
  q: "login",
  assigneeIds: ["11111111-1111-4111-8111-111111111111"],
  labels: ["urgent"],
  types: ["bug"],
  epics: ["Launch epic"],
  mine: true,
  blocked: true,
  groupBy: "assignee",
};

describe("saved-view params (A9)", () => {
  it("round-trips URL params", () => {
    expect(parseBoardViewParams(boardViewParams(FULL), true)).toEqual(FULL);
    expect(boardViewParams({ ...FULL, scope: "all", q: "", mine: false, blocked: false, groupBy: "none" })).toEqual({
      assignee: FULL.assigneeIds[0],
      label: "urgent",
      type: "bug",
      epic: "Launch epic",
    });
  });

  it("defaults scope to all (historical board behaviour)", () => {
    expect(parseBoardScope(undefined, true)).toBe("all");
    expect(parseBoardScope(undefined, false)).toBe("all");
    expect(parseBoardScope("backlog", true)).toBe("backlog");
    expect(parseBoardScope("active", true)).toBe("active");
    expect(parseBoardScope("bogus", true)).toBe("all");
  });

  it("round-trips chips (text query travels separately)", () => {
    const chips = encodeSavedViewChips(FULL);
    expect(decodeSavedViewChips(chips)).toEqual({
      scope: "backlog",
      assigneeIds: FULL.assigneeIds,
      labels: ["urgent"],
      types: ["bug"],
      epics: ["Launch epic"],
      mine: true,
      blocked: true,
      groupBy: "assignee",
    });
    expect(
      encodeSavedViewChips({
        ...FULL,
        scope: "active",
        mine: false,
        blocked: false,
        groupBy: "none",
        assigneeIds: [],
        labels: [],
        types: [],
        epics: [],
      }),
    ).toEqual(["scope:active"]);
  });

  const MANY: BoardViewState = {
    ...FULL,
    assigneeIds: [...FULL.assigneeIds, "22222222-2222-4222-8222-222222222222"],
    labels: ["urgent", "a,b"],
    types: ["bug", "task"],
    epics: ["Launch epic", "Billing"],
  };

  it("round-trips several values through the URL, the store and chips", () => {
    const params = boardViewParams(MANY);
    expect(toSearchParams(params).getAll("type")).toEqual(["bug", "task"]);
    expect(parseBoardViewParams(params, true)).toEqual(MANY);
    expect(parseBoardViewParams(storedToParams({ version: 2, params }), true)).toEqual(MANY);
    const { q: _q, ...rest } = MANY;
    expect(decodeSavedViewChips(encodeSavedViewChips(MANY))).toEqual(rest);
  });

  it("reads old single-value saved views", () => {
    const legacy = storedToParams({ chips: ["type:bug", "label:urgent"], query: "login" });
    expect(parseBoardViewParams(legacy, true)).toMatchObject({ q: "login", types: ["bug"], labels: ["urgent"] });
    expect(parseBoardViewParams(storedToParams({ version: 2, params: { type: "bug" } }), true).types).toEqual(["bug"]);
  });

  it("ignores malformed assignees and duplicates, and reads me as My tickets", () => {
    const view = parseBoardViewParams({ assignee: ["nope", "me"], type: ["bug", "bug", ""] }, true);
    expect(view).toMatchObject({ assigneeIds: [], mine: true, types: ["bug"] });
  });
});
